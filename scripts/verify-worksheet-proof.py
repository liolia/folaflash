"""Print synthetic worksheet fixtures with native WebKit and verify physical geometry.

Generate the HTML with worksheet-proof.tsx and compile render-print-proof.swift first.
Only temporary proof files are read/written; the application's database is never opened.
"""
import json
from pathlib import Path
import subprocess
import sys

renderer = sys.argv[1] if len(sys.argv) > 1 else '/tmp/folaflash-render-print-proof'
proofs = Path('tmp/pdfs')
cases = [(f'worksheets-{size}-{mode}', size, mode, 7) for size in (15, 20, 25) for mode in ('blank', 'guided', 'trace')]
cases.append(('worksheets-boundary', 25, 'guided', 3))
cases.append(('worksheets-no-captions', 15, 'blank', 2))
cases.append(('worksheets-system-font', 20, 'blank', 3))
for name, size, mode, count in cases:
    subprocess.run([renderer, str(proofs / (name + '.html')), str(proofs / (name + '.pdf'))], timeout=55, check=True)
    report = json.loads((proofs / (name + '.json')).read_text())
    assert not report['overflow'], name
    assert len(report['pages']) == len(report['geometry']), name
    expected_pages = 1 if name == 'worksheets-system-font' else 2 if size in (20, 25) or name == 'worksheets-no-captions' else 1
    assert len(report['pages']) == expected_pages, name
    found = []
    rows = 0
    for page in report['geometry']:
        assert abs(page['width'] - 210) < .02 and abs(page['height'] - 297) < .02, name
        for block in page['blocks']:
            found.append(block['id'])
            assert abs(block['x'] - 5) < .02 and block['y'] >= 4.98, (name, block)
            assert block['y'] + block['h'] <= 290.02, (name, block)
        for row in page['writingRows']:
            rows += 1
            assert len(row['cells']) == 200 // size, (name, row)
            assert abs(row['h'] - size) < .02 and row['y'] + row['h'] <= 290.02, (name, row)
            for cell in row['cells']:
                assert abs(cell['w'] - size) < .02 and abs(cell['h'] - size) < .02, (name, cell)
                assert cell['inkWidth'] <= size * .98 + .02 and cell['inkHeight'] <= size * .98 + .02, (name, cell)
                expected_pt = size * (.7 if name == 'worksheets-system-font' else .95) * 72 / 25.4
                assert abs(cell['fontPt'] - expected_pt) < .02, (name, cell)
                if mode == 'trace':
                    assert cell['ink'] in ('gray', 'empty'), (name, cell)
                if mode == 'blank':
                    assert cell['ink'] in ('black', 'empty'), (name, cell)
    assert found == [f'writing-{index}' for index in range(count)], (name, found)
    expected_rows = 3 if name == 'worksheets-system-font' else 13 if name == 'worksheets-boundary' else 36 if name == 'worksheets-no-captions' else 8
    assert rows == expected_rows, (name, rows)
    print(f'{name}: A4, page count, square cells, complete word blocks and ink modes passed', flush=True)
failure = subprocess.run([renderer, str(proofs / 'worksheets-caption-overflow.html'), str(proofs / 'worksheets-caption-overflow.pdf')], timeout=55, capture_output=True, text=True)
assert failure.returncode != 0 and 'Card text does not fit:' in failure.stderr, failure.stderr
print('worksheets-caption-overflow: actual WebKit measurements block oversized captions', flush=True)
