export const WORKSHEET_STYLES = `
.ws-blocks { width: 200mm; height: 285mm; display: flex; flex-direction: column; gap: 4mm; }
.ws-block { width: 200mm; flex: none; }
.ws-caption { width: 200mm; display: flex; align-items: center; padding-bottom: 1mm; }
.ws-caption-content { width: 100%; font-size: 10pt; line-height: 1.3; }
.ws-caption-content .ws-word, .ws-caption-content .ws-translation { margin: 0; padding: 0; color: #222; font-size: inherit; line-height: 1.3; font-weight: 400; white-space: pre-wrap; overflow-wrap: anywhere; }
.ws-caption-content .ws-word { font-size: 1.2em; }
.ws-caption-content .ws-translation { margin-top: 1mm; }
.ws-reading { margin-left: 3mm; font-size: .85em; }
.ws-row { position: relative; display: flex; flex: none; }
.ws-character { position: relative; z-index: 2; display: flex; align-items: center; justify-content: center; flex: none; font-weight: 400; line-height: 1; color: #111; }
.ws-gray { color: #aaa; }
.ws-sheet[data-font="kaiti"] .ws-character, .ws-sheet[data-font="kaiti"] .ws-word>span[lang="zh"] { font-family: "MezhduDelomKaiTi", serif; font-synthesis: none; }
.ws-row .ws-guides { position: absolute; z-index: 1; inset: 0; width: 100%; height: 100%; overflow: visible; pointer-events: none; }
`;
