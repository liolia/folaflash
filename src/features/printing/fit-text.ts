/** Same physical measurements for the preview and the printable DOM. Never clip content silently. */
export function fitPrintText(root: ParentNode): string[] {
  const overflow = new Set<string>();
  for (const cell of root.querySelectorAll<HTMLElement>('.fc-card[data-card-id]:not([data-card-id=""])')) {
    const content = cell.querySelector<HTMLElement>('.fc-content');
    if (!content) continue;
    const word = content.querySelector<HTMLElement>('.fc-word');
    if (word) word.style.overflowWrap = 'normal';
    const style = getComputedStyle(cell);
    const width = cell.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    const height = cell.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
    if (width <= 0 || height <= 0) throw new Error('Print layout is not measurable');
    const fits = () => content.scrollWidth <= width + 0.75 && content.scrollHeight <= height + 0.75;
    const min = 14;
    const max = cell.dataset.largeScript === 'true' ? 32 : 16;
    let low = min, high = max, best = min;
    content.style.fontSize = `${min}pt`;
    // Prefer a slightly smaller font to splitting a word across lines. Only
    // unusually long words fall back to character wrapping at the readable minimum.
    if (!fits() && word) {
      word.style.overflowWrap = 'anywhere';
      if (!fits()) overflow.add(cell.dataset.cardId!);
      continue;
    }
    if (!fits()) { overflow.add(cell.dataset.cardId!); continue; }
    while (low <= high) {
      const size = Math.floor((low + high) / 2);
      content.style.fontSize = `${size}pt`;
      if (fits()) { best = size; low = size + 1; } else high = size - 1;
    }
    content.style.fontSize = `${best}pt`;
  }
  return [...overflow];
}
