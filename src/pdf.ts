// PDF export: lay the score out on A4 pages, draw each page as SVG,
// rasterize it at high resolution (so any title text, Arabic included, renders correctly).
import { jsPDF } from 'jspdf';
import { layoutSystems, renderSystems, SYSTEM_HEIGHT } from './render';
import type { Measure, Settings } from './score';

const PAGE_W = 800;
const PAGE_H = Math.round(PAGE_W * Math.SQRT2); // A4 proportions
const SCALE = 3;

async function svgToPng(svg: SVGSVGElement): Promise<string> {
  svg.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  const url = URL.createObjectURL(
    new Blob([new XMLSerializer().serializeToString(svg)], { type: 'image/svg+xml' }),
  );
  try {
    const img = new Image();
    await new Promise<void>((ok, fail) => {
      img.onload = () => ok();
      img.onerror = () => fail(new Error('page render failed'));
      img.src = url;
    });
    const canvas = document.createElement('canvas');
    canvas.width = PAGE_W * SCALE;
    canvas.height = PAGE_H * SCALE;
    const c = canvas.getContext('2d')!;
    c.fillStyle = '#fff';
    c.fillRect(0, 0, canvas.width, canvas.height);
    c.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/png');
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function exportPdf(measures: Measure[], s: Settings): Promise<void> {
  const systems = layoutSystems(measures, s, PAGE_W);
  const holder = document.createElement('div');
  holder.dir = 'ltr';
  holder.style.cssText = 'position:fixed;left:-10000px;top:0;background:#fff';
  document.body.appendChild(holder);
  try {
    const pdf = new jsPDF({ unit: 'pt', format: 'a4' });
    const pw = pdf.internal.pageSize.getWidth();
    const ph = pdf.internal.pageSize.getHeight();
    let i = 0;
    let page = 0;
    while (i < systems.length) {
      const top = page === 0 && s.title ? 70 : 10;
      const fit = Math.max(1, Math.floor((PAGE_H - top - 20) / SYSTEM_HEIGHT));
      const chunk = systems.slice(i, i + fit);
      renderSystems(holder, measures, s, chunk, {
        width: PAGE_W,
        height: PAGE_H,
        selected: null,
        title: page === 0 ? s.title : undefined,
      });
      const png = await svgToPng(holder.querySelector('svg')!);
      if (page > 0) pdf.addPage();
      pdf.addImage(png, 'PNG', 0, 0, pw, ph);
      i += chunk.length;
      page++;
    }
    pdf.save(`${s.title || 'piano'}.pdf`);
  } finally {
    holder.remove();
  }
}
