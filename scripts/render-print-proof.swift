// A local artifact renderer, not UI automation: the same HTML is printed by an off-screen WebKit view.
import AppKit
import WebKit
import PDFKit
import Darwin

func fail(_ message: String) -> Never {
    FileHandle.standardError.write(Data((message + "\n").utf8)); exit(1)
}
// Reproduce the app's single fixed font URL without installing or bundling fonts.
final class WorksheetFontHandler: NSObject, WKURLSchemeHandler {
    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        guard let url = task.request.url else { return }
        let file = URL(fileURLWithPath: "/Applications/Microsoft Word.app/Contents/Resources/DFonts/Kaiti.ttf")
        let bytes = url.path == "/kaiti.ttf" ? (try? Data(contentsOf: file)) : nil
        let response = HTTPURLResponse(url: url, statusCode: bytes == nil ? 404 : 200, httpVersion: nil, headerFields: ["Content-Type": "font/ttf", "Access-Control-Allow-Origin": "*"])!
        task.didReceive(response); task.didReceive(bytes ?? Data()); task.didFinish()
    }
    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {}
}
final class ProofRenderer: NSObject, WKNavigationDelegate {
    let output: URL
    var window: NSWindow?
    var report: [String: Any] = [:]
    init(output: URL) { self.output = output }
    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) { fail(error.localizedDescription) }
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        webView.callAsyncJavaScript("""
        await document.fonts.ready;
        document.querySelector('#qa-modal').showModal();
        const overflow = window.fitPrintText(document);
        const sheets = [...document.querySelectorAll('.fc-sheet')];
        const mm = 96 / 25.4;
        const geometry = sheets.map(page => {
          const box = page.getBoundingClientRect();
          const worksheet = page.classList.contains('ws-sheet');
          const grid = page.querySelector(worksheet ? '.ws-blocks' : '.fc-grid').getBoundingClientRect();
          const cells = [...page.querySelectorAll('.fc-card')].map(cell => {
            const r = cell.getBoundingClientRect();
            const word = cell.querySelector('.fc-word');
            const range = document.createRange();
            if (word) range.selectNodeContents(word);
            const textLines = word ? range.getClientRects().length : 0;
            const splitWords = [];
            if (word?.firstChild?.nodeType === Node.TEXT_NODE) {
              for (const match of word.textContent.matchAll(/\\S+/gu)) {
                range.setStart(word.firstChild, match.index); range.setEnd(word.firstChild, match.index + match[0].length);
                const rows = new Set([...range.getClientRects()].filter(r => r.width > .5).map(r => Math.round(r.top)));
                if (rows.size > 1) splitWords.push(match[0]);
              }
            }
            return { id: cell.dataset.cardId, x: (r.left - box.left) / mm, y: (r.top - box.top) / mm, w: r.width / mm, h: r.height / mm,
              text: word?.textContent ?? '', fontPt: word ? parseFloat(getComputedStyle(word).fontSize) * 72 / 96 : null,
              textLines, splitWords };
          });
          const blocks = [...page.querySelectorAll('.ws-block')].map(block => {
            const r = block.getBoundingClientRect();
            return { id: block.dataset.cardId, x: (r.left - box.left) / mm, y: (r.top - box.top) / mm, w: r.width / mm, h: r.height / mm };
          });
          const writingRows = [...page.querySelectorAll('.ws-row')].map(row => {
            const r = row.getBoundingClientRect();
            const canvas = document.createElement('canvas'), context = canvas.getContext('2d');
            return { x: (r.left - box.left) / mm, y: (r.top - box.top) / mm, w: r.width / mm, h: r.height / mm,
              cells: [...row.querySelectorAll('.ws-character')].map(cell => {
                const c = cell.getBoundingClientRect();
                const style = getComputedStyle(cell);
                context.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
                const ink = context.measureText(cell.textContent);
                return { text: cell.textContent, ink: cell.dataset.ink, w: c.width / mm, h: c.height / mm,
                  fontPt: parseFloat(style.fontSize) * 72 / 96, fontFamily: style.fontFamily,
                  inkWidth: (ink.actualBoundingBoxLeft + ink.actualBoundingBoxRight) / mm,
                  inkHeight: (ink.actualBoundingBoxAscent + ink.actualBoundingBoxDescent) / mm };
              }) };
          });
          return { kind: worksheet ? 'worksheet' : 'cards', side: page.dataset.side ?? '', sheet: page.dataset.sheet, width: box.width / mm, height: box.height / mm, gridWidth: grid.width / mm, gridHeight: grid.height / mm, cells, blocks, writingRows };
        });
        return {overflow, geometry};
        """, arguments: [:], in: nil, in: .page) { result in
            switch result {
            case .failure(let error): fail(error.localizedDescription)
            case .success(let value):
                guard let report = value as? [String: Any], let overflow = report["overflow"] as? [String], overflow.isEmpty else { fail("Card text does not fit: \(value)") }
                self.report = report
                self.saveReport()
                let info = NSPrintInfo.shared.copy() as! NSPrintInfo
                info.paperSize = NSSize(width: 210 * 72 / 25.4, height: 297 * 72 / 25.4)
                info.orientation = .portrait
                info.topMargin = 0; info.bottomMargin = 0; info.leftMargin = 0; info.rightMargin = 0
                info.horizontalPagination = .fit; info.verticalPagination = .automatic
                info.jobDisposition = .save
                info.dictionary()[NSPrintInfo.AttributeKey.jobSavingURL] = self.output
                let operation = webView.printOperation(with: info)
                operation.showsPrintPanel = false; operation.showsProgressPanel = false
                operation.canSpawnSeparateThread = true
                operation.runModal(for: self.window!, delegate: self, didRun: #selector(self.didPrint(_:success:contextInfo:)), contextInfo: nil)
            }
        }
    }
    func saveReport() {
        do {
            let data = try JSONSerialization.data(withJSONObject: self.report, options: [.prettyPrinted, .sortedKeys])
            try data.write(to: output.deletingPathExtension().appendingPathExtension("json"))
        } catch { fail(error.localizedDescription) }
    }
    @objc func didPrint(_ operation: NSPrintOperation, success: Bool, contextInfo: UnsafeMutableRawPointer?) {
        DispatchQueue.main.async {
                guard success, let pdf = PDFDocument(url: self.output) else { fail("PDF generation failed") }
                guard pdf.pageCount == (self.report["geometry"] as? [[String: Any]])?.count else { fail("Wrong PDF page count: \(pdf.pageCount)") }
                var pages: [[String: Any]] = []
                for index in 0..<pdf.pageCount {
                    guard let page = pdf.page(at: index) else { fail("Missing PDF page") }
                    let bounds = page.bounds(for: .mediaBox)
                    guard abs(bounds.width - 210 * 72 / 25.4) < 1, abs(bounds.height - 297 * 72 / 25.4) < 1 else { fail("Paper is not A4") }
                    let text = page.string ?? ""
                    guard !text.contains("ИНТЕРФЕЙС") else { fail("Application UI leaked into printed pages") }
                    let image = page.thumbnail(of: NSSize(width: 1191, height: 1684), for: .mediaBox)
                    guard let tiff = image.tiffRepresentation, let rep = NSBitmapImageRep(data: tiff), let png = rep.representation(using: .png, properties: [:]) else { fail("PDF render failed") }
                    let imageURL = self.output.deletingPathExtension().appendingPathExtension("page-\(index + 1).png")
                    do { try png.write(to: imageURL) } catch { fail(error.localizedDescription) }
                    pages.append(["width": bounds.width, "height": bounds.height, "text": text, "png": imageURL.path])
                }
                self.report["pages"] = pages
                self.saveReport()
                print("Rendered \(pdf.pageCount) A4 pages: \(self.output.path)")
                exit(0)
        }
    }
}
guard CommandLine.arguments.count == 3 else { fail("Usage: render-print-proof input.html output.pdf") }
var fileLimit = rlimit(rlim_cur: 30 * 1024 * 1024, rlim_max: 30 * 1024 * 1024)
setrlimit(RLIMIT_FSIZE, &fileLimit)
let application = NSApplication.shared
application.setActivationPolicy(.prohibited)
let output = URL(fileURLWithPath: CommandLine.arguments[2])
let renderer = ProofRenderer(output: output)
let configuration = WKWebViewConfiguration()
configuration.setURLSchemeHandler(WorksheetFontHandler(), forURLScheme: "worksheet-font")
let view = WKWebView(frame: NSRect(x: 0, y: 0, width: 210 * 96 / 25.4, height: 800), configuration: configuration)
let window = NSWindow(contentRect: view.frame, styleMask: .borderless, backing: .buffered, defer: false)
window.contentView = view; renderer.window = window
view.navigationDelegate = renderer
do { view.loadHTMLString(try String(contentsOfFile: CommandLine.arguments[1], encoding: .utf8), baseURL: nil) } catch { fail(error.localizedDescription) }
Timer.scheduledTimer(withTimeInterval: 45, repeats: false) { _ in fail("WebKit rendering timed out") }
application.run()
