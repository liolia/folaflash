// Shared by the actual print DOM and the WebKit/PDF layout checks.
export const PRINT_STYLES = `
.fc-sheet { position: relative; width: 210mm; height: 297mm; padding: 23.5mm 25mm; margin: 0; background: white; color: #111; box-sizing: border-box; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; font-synthesis: none; line-height: 1.25; }
.fc-sheet * { box-sizing: border-box; }
.fc-grid { width: 160mm; height: 250mm; display: grid; grid-template-columns: repeat(4, 40mm); grid-template-rows: repeat(5, 50mm); }
.fc-card { min-width: 0; min-height: 0; width: 40mm; height: 50mm; padding: 3mm; display: flex; align-items: center; justify-content: center; }
.fc-sheet .fc-cut-grid { position: absolute; z-index: 1; top: 23.5mm; left: 25mm; width: 160mm; height: 250mm; overflow: visible; pointer-events: none; }
.fc-content { width: 100%; min-width: 0; flex-shrink: 0; display: flex; flex-direction: column; gap: 2mm; }
.fc-content .fc-word { width: 100%; margin: 0; padding: 0; font-size: inherit; font-weight: 400; color: #111; line-height: 1.25; white-space: pre-wrap; overflow-wrap: anywhere; text-align: center; }
.fc-content .fc-reading { width: 100%; margin: 0; padding: 0; font-size: max(8pt, .34em); color: #333; font-weight: 400; line-height: 1.3; white-space: pre-wrap; overflow-wrap: anywhere; text-align: center; }
.fc-footer { position: absolute; left: 25mm; right: 25mm; bottom: 12mm; display: flex; justify-content: space-between; gap: 4mm; color: #666; font-size: 7pt; font-weight: 400; line-height: 1.25; }
.flashcard-print-output { position: absolute; top: 0; left: 0; visibility: hidden; pointer-events: none; }
.fc-sheet { break-after: page; page-break-after: always; break-inside: avoid; page-break-inside: avoid; }
.fc-sheet:last-child { break-after: auto; page-break-after: auto; }
@page { size: A4 portrait; margin: 0; }
@media print {
  html, body { width: 210mm !important; height: auto !important; min-height: 0 !important; margin: 0 !important; padding: 0 !important; overflow: visible !important; background: white !important; }
  body > :not(.flashcard-print-output) { display: none !important; }
  dialog::backdrop { display: none !important; background: transparent !important; }
  .flashcard-print-output { display: block !important; position: static !important; visibility: visible !important; pointer-events: auto; }
  /* WebKit can round a full 297mm block onto an extra blank page. The 1mm
     pagination reserve leaves the grid, its 40x50mm cells and top offset intact. */
  .fc-sheet { height: 296mm !important; margin: 0 !important; box-shadow: none !important; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
}
`;
