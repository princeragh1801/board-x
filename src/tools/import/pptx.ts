import { strFromU8, unzipSync, type Unzipped } from 'fflate';

/**
 * Minimal PowerPoint (.pptx) reader: slide size, text boxes (kept as editable text), pictures and
 * solid backgrounds. Placeholders without their own position inherit it from the slide layout or
 * master, as PowerPoint does. Charts, tables and SmartArt are skipped.
 *
 * All positions are in CSS px (1 px = 9525 EMU).
 */

export const EMU_PER_PX = 9525;

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface TextParagraph {
  text: string;
  /** Font size in px */
  fontSize: number;
  bold: boolean;
  color: string;
  align: 'left' | 'center' | 'right';
  bullet: boolean;
}

export type SlideItem =
  | { kind: 'text'; box: Box; paragraphs: TextParagraph[]; anchor: 'top' | 'middle' | 'bottom' }
  | { kind: 'image'; box: Box; dataUrl: string; mimeType: string };

export interface Slide {
  background?: string;
  items: SlideItem[];
}

export interface Deck {
  width: number;
  height: number;
  slides: Slide[];
}

const NS = {
  p: 'http://schemas.openxmlformats.org/presentationml/2006/main',
  a: 'http://schemas.openxmlformats.org/drawingml/2006/main',
  r: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships',
  rel: 'http://schemas.openxmlformats.org/package/2006/relationships',
};

const MIME: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  bmp: 'image/bmp',
  svg: 'image/svg+xml',
  webp: 'image/webp',
};

function parseXml(text: string): Document {
  return new DOMParser().parseFromString(text, 'application/xml');
}

function children(el: Element | Document, ns: string, name: string): Element[] {
  return Array.from(el.childNodes).filter(
    (n): n is Element =>
      n.nodeType === 1 && (n as Element).localName === name && (n as Element).namespaceURI === ns,
  );
}

function child(
  el: Element | Document | undefined | null,
  ns: string,
  name: string,
): Element | undefined {
  return el ? children(el, ns, name)[0] : undefined;
}

function path(
  el: Element | Document | undefined | null,
  ...steps: [string, string][]
): Element | undefined {
  let cur: Element | Document | undefined | null = el;
  for (const [ns, name] of steps) cur = child(cur, ns, name);
  return cur as Element | undefined;
}

function emu(v: string | null | undefined): number {
  return v ? Number(v) / EMU_PER_PX : 0;
}

/** Resolve a relative target ("../media/image1.png") against the folder of `from`. */
function resolvePath(from: string, target: string): string {
  if (target.startsWith('/')) return target.slice(1);
  const parts = from.split('/').slice(0, -1);
  for (const seg of target.split('/')) {
    if (seg === '..') parts.pop();
    else if (seg !== '.') parts.push(seg);
  }
  return parts.join('/');
}

function relsPath(partPath: string): string {
  const i = partPath.lastIndexOf('/');
  return `${partPath.slice(0, i)}/_rels/${partPath.slice(i + 1)}.rels`;
}

class Package {
  constructor(private readonly files: Unzipped) {}

  text(name: string): string | undefined {
    const f = this.files[name];
    return f ? strFromU8(f) : undefined;
  }

  xml(name: string): Document | undefined {
    const t = this.text(name);
    return t ? parseXml(t) : undefined;
  }

  bytes(name: string): Uint8Array | undefined {
    return this.files[name];
  }

  /** Relationship id → { target path, type } for a part */
  rels(partPath: string): Map<string, { target: string; type: string }> {
    const map = new Map<string, { target: string; type: string }>();
    const doc = this.xml(relsPath(partPath));
    if (!doc) return map;
    for (const r of Array.from(doc.getElementsByTagNameNS(NS.rel, 'Relationship'))) {
      const mode = r.getAttribute('TargetMode');
      if (mode === 'External') continue;
      map.set(r.getAttribute('Id') ?? '', {
        target: resolvePath(partPath, r.getAttribute('Target') ?? ''),
        type: r.getAttribute('Type') ?? '',
      });
    }
    return map;
  }
}

function toDataUrl(bytes: Uint8Array, mime: string): string {
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return `data:${mime};base64,${btoa(bin)}`;
}

function readBox(spPr: Element | undefined): Box | undefined {
  const xfrm = child(spPr, NS.a, 'xfrm');
  const off = child(xfrm, NS.a, 'off');
  const ext = child(xfrm, NS.a, 'ext');
  if (!off || !ext) return undefined;
  return {
    x: emu(off.getAttribute('x')),
    y: emu(off.getAttribute('y')),
    width: emu(ext.getAttribute('cx')),
    height: emu(ext.getAttribute('cy')),
  };
}

function placeholderKey(sp: Element): { type: string; idx: string } | undefined {
  const ph = path(sp, [NS.p, 'nvSpPr'], [NS.p, 'nvPr'], [NS.p, 'ph']);
  if (!ph) return undefined;
  return { type: ph.getAttribute('type') ?? 'body', idx: ph.getAttribute('idx') ?? '' };
}

/** Find the matching placeholder's box in a layout or master. */
function placeholderBox(
  doc: Document | undefined,
  key: { type: string; idx: string },
): Box | undefined {
  if (!doc) return undefined;
  const tree = path(doc.documentElement, [NS.p, 'cSld'], [NS.p, 'spTree']);
  if (!tree) return undefined;
  const shapes = children(tree, NS.p, 'sp');
  const norm = (t: string) => (t === 'ctrTitle' ? 'title' : t === 'subTitle' ? 'body' : t);
  const byIdx = key.idx ? shapes.find((s) => placeholderKey(s)?.idx === key.idx) : undefined;
  const byType = shapes.find((s) => {
    const k = placeholderKey(s);
    return k && norm(k.type) === norm(key.type);
  });
  const found = byIdx ?? byType;
  return found ? readBox(child(found, NS.p, 'spPr')) : undefined;
}

function defaultFontSize(phType: string | undefined): number {
  if (phType === 'title' || phType === 'ctrTitle') return 44;
  if (phType === 'subTitle') return 24;
  return 18;
}

function readColor(el: Element | undefined): string | undefined {
  const srgb = path(el, [NS.a, 'solidFill'], [NS.a, 'srgbClr']);
  const v = srgb?.getAttribute('val');
  return v ? `#${v.toLowerCase()}` : undefined;
}

function readParagraphs(txBody: Element, phType: string | undefined): TextParagraph[] {
  const out: TextParagraph[] = [];
  const isTitle = phType === 'title' || phType === 'ctrTitle';
  for (const p of children(txBody, NS.a, 'p')) {
    const runs = [...children(p, NS.a, 'r'), ...children(p, NS.a, 'fld')];
    const text = Array.from(p.childNodes)
      .filter((n): n is Element => n.nodeType === 1)
      .map((n) => {
        if (n.localName === 'br') return '\n';
        if (n.localName === 'r' || n.localName === 'fld')
          return child(n, NS.a, 't')?.textContent ?? '';
        return '';
      })
      .join('');
    const firstRpr =
      runs.map((r) => child(r, NS.a, 'rPr')).find(Boolean) ?? child(p, NS.a, 'endParaRPr');
    const sz = firstRpr?.getAttribute('sz');
    const pt = sz ? Number(sz) / 100 : defaultFontSize(phType);
    const pPr = child(p, NS.a, 'pPr');
    const algn = pPr?.getAttribute('algn');
    const noBullet = !!child(pPr, NS.a, 'buNone');
    out.push({
      text,
      fontSize: (pt * 96) / 72,
      bold: firstRpr?.getAttribute('b') === '1' || isTitle,
      color: readColor(firstRpr) ?? '#1e1e1e',
      align: algn === 'ctr' ? 'center' : algn === 'r' ? 'right' : 'left',
      bullet:
        !noBullet && (phType === 'body' || !!child(pPr, NS.a, 'buChar')) && text.trim() !== '',
    });
  }
  // Drop trailing empty paragraphs.
  while (out.length && !out[out.length - 1].text.trim()) out.pop();
  return out;
}

export function parsePptx(data: ArrayBuffer | Uint8Array): Deck {
  const files = unzipSync(data instanceof Uint8Array ? data : new Uint8Array(data));
  const pkg = new Package(files);
  const presPath = 'ppt/presentation.xml';
  const pres = pkg.xml(presPath);
  if (!pres) throw new Error('Not a PowerPoint file (ppt/presentation.xml missing)');
  const root = pres.documentElement;
  const sz = child(root, NS.p, 'sldSz');
  const deck: Deck = {
    width: emu(sz?.getAttribute('cx')) || 960,
    height: emu(sz?.getAttribute('cy')) || 540,
    slides: [],
  };
  const presRels = pkg.rels(presPath);
  const ids = children(child(root, NS.p, 'sldIdLst') ?? root, NS.p, 'sldId');

  for (const sldId of ids) {
    const rid = sldId.getAttributeNS(NS.r, 'id') ?? '';
    const slidePath = presRels.get(rid)?.target;
    const slideDoc = slidePath ? pkg.xml(slidePath) : undefined;
    if (!slidePath || !slideDoc) continue;
    const slideRels = pkg.rels(slidePath);
    const layoutPath = Array.from(slideRels.values()).find((r) =>
      r.type.endsWith('/slideLayout'),
    )?.target;
    const layoutDoc = layoutPath ? pkg.xml(layoutPath) : undefined;
    const masterPath = layoutPath
      ? Array.from(pkg.rels(layoutPath).values()).find((r) => r.type.endsWith('/slideMaster'))
          ?.target
      : undefined;
    const masterDoc = masterPath ? pkg.xml(masterPath) : undefined;

    const slide: Slide = { items: [] };
    const cSld = child(slideDoc.documentElement, NS.p, 'cSld');
    slide.background = readColor(path(cSld, [NS.p, 'bg'], [NS.p, 'bgPr']));
    const tree = child(cSld, NS.p, 'spTree');

    const visit = (container: Element | undefined) => {
      if (!container) return;
      for (const el of Array.from(container.childNodes).filter(
        (n): n is Element => n.nodeType === 1,
      )) {
        if (el.localName === 'grpSp') {
          // Groups: children use the group's coordinate space; flattening without the transform
          // is right for the common case of an unscaled group.
          visit(el);
        } else if (el.localName === 'sp') {
          const txBody = child(el, NS.p, 'txBody');
          if (!txBody) continue;
          const ph = placeholderKey(el);
          const box =
            readBox(child(el, NS.p, 'spPr')) ??
            (ph ? (placeholderBox(layoutDoc, ph) ?? placeholderBox(masterDoc, ph)) : undefined);
          const paragraphs = readParagraphs(txBody, ph?.type);
          const anchorAttr = child(txBody, NS.a, 'bodyPr')?.getAttribute('anchor');
          const isTitle = ph?.type === 'title' || ph?.type === 'ctrTitle';
          const anchor =
            anchorAttr === 'ctr' || (!anchorAttr && isTitle)
              ? 'middle'
              : anchorAttr === 'b'
                ? 'bottom'
                : 'top';
          if (box && paragraphs.some((p) => p.text.trim())) {
            slide.items.push({ kind: 'text', box, paragraphs, anchor });
          }
        } else if (el.localName === 'pic') {
          const blip = path(el, [NS.p, 'blipFill'], [NS.a, 'blip']);
          const embed = blip?.getAttributeNS(NS.r, 'embed');
          const target = embed ? slideRels.get(embed)?.target : undefined;
          const bytes = target ? pkg.bytes(target) : undefined;
          const box = readBox(child(el, NS.p, 'spPr'));
          const ext = target?.split('.').pop()?.toLowerCase() ?? '';
          if (bytes && box && MIME[ext]) {
            slide.items.push({
              kind: 'image',
              box,
              dataUrl: toDataUrl(bytes, MIME[ext]),
              mimeType: MIME[ext],
            });
          }
        }
      }
    };
    visit(tree);
    deck.slides.push(slide);
  }
  return deck;
}
