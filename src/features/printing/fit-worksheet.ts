/** Measure the same physical layout in both the scaled preview and the print portal. */
export function fitWorksheetText(root: ParentNode): string[] {
  const overflow = new Set<string>();
  for (const block of root.querySelectorAll<HTMLElement>('.ws-block')) {
    const caption = block.querySelector<HTMLElement>('.ws-caption');
    const content = block.querySelector<HTMLElement>('.ws-caption-content');
    if (!caption || !content) continue;
    const style = getComputedStyle(caption);
    const height = caption.clientHeight - parseFloat(style.paddingBottom);
    if (!caption.clientWidth || height <= 0) throw new Error('Worksheet layout is not measurable');
    let fits = false;
    for (const size of [10, 9, 8]) {
      content.style.fontSize = `${size}pt`;
      if (content.scrollWidth <= caption.clientWidth + .75 && content.scrollHeight <= height + .75) { fits = true; break; }
    }
    if (!fits) overflow.add(block.dataset.cardId!);
  }
  for (const page of root.querySelectorAll<HTMLElement>('.ws-blocks')) {
    if (!page.clientHeight || !page.clientWidth) throw new Error('Worksheet layout is not measurable');
    if (page.scrollHeight > page.clientHeight + .75 || page.scrollWidth > page.clientWidth + .75) {
      for (const block of page.querySelectorAll<HTMLElement>('.ws-block')) overflow.add(block.dataset.cardId!);
    }
  }
  return [...overflow];
}
