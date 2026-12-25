import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

const cropped = new Map(); // imagem → endereço já sem as margens em branco

/** O Fluig Studio exporta o fluxo com grandes margens brancas à direita e embaixo: recorta no navegador. */
async function crop(url) {
  if (cropped.has(url)) return cropped.get(url);
  const res = await fetch(url);
  if (!res.ok) throw new Error('imagem indisponível');
  const bitmap = await createImageBitmap(await res.blob());
  const { width, height } = bitmap;
  const k = Math.min(1, 800 / width);
  const small = document.createElement('canvas');
  small.width = Math.max(1, Math.round(width * k));
  small.height = Math.max(1, Math.round(height * k));
  const sctx = small.getContext('2d', { willReadFrequently: true });
  sctx.fillStyle = '#fff';
  sctx.fillRect(0, 0, small.width, small.height);
  sctx.drawImage(bitmap, 0, 0, small.width, small.height);
  const px = sctx.getImageData(0, 0, small.width, small.height).data;
  let [x0, y0, x1, y1] = [small.width, small.height, -1, -1];
  for (let i = 0; i < px.length; i += 4) {
    if (px[i] > 245 && px[i + 1] > 245 && px[i + 2] > 245) continue;
    const x = (i / 4) % small.width;
    const y = Math.floor(i / 4 / small.width);
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    y0 = Math.min(y0, y);
    y1 = Math.max(y1, y);
  }
  if (x1 < 0) [x0, y0, x1, y1] = [0, 0, small.width, small.height];
  const left = Math.max(0, Math.floor((x0 - 2) / k));
  const top = Math.max(0, Math.floor((y0 - 2) / k));
  const w = Math.min(width, Math.ceil((x1 + 3) / k)) - left;
  const h = Math.min(height, Math.ceil((y1 + 3) / k)) - top;
  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const octx = out.getContext('2d');
  octx.fillStyle = '#fff';
  octx.fillRect(0, 0, w, h);
  octx.drawImage(bitmap, -left, -top);
  bitmap.close();
  const blob = await new Promise((ok) => out.toBlob(ok));
  const result = { src: URL.createObjectURL(blob), w, h };
  cropped.set(url, result);
  return result;
}

/** Fluxo em tela cheia, com zoom e rolagem. */
function FlowViewer({ flow, image, onClose }) {
  const [zoom, setZoom] = useState(null); // null = ajustado à tela
  const area = useRef(null);
  const closeRef = useRef(null);
  const drag = useRef(null);

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e) => {
      if (e.key !== 'Escape') return;
      e.stopImmediatePropagation(); // fecha só a imagem, não a conversa
      onClose();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  const fit = () => Math.min(1, area.current.clientWidth / image.w, area.current.clientHeight / image.h);
  const change = (factor) => setZoom((z) => Math.min(2, Math.max(fit(), (z ?? fit()) * factor)));
  // arrastar com o mouse; no toque, a rolagem do navegador já resolve
  const onDown = (e) => {
    if (e.pointerType !== 'mouse') return;
    e.preventDefault();
    const a = area.current;
    drag.current = { x: e.clientX + a.scrollLeft, y: e.clientY + a.scrollTop };
    a.setPointerCapture(e.pointerId);
  };
  const onMove = (e) => {
    if (!drag.current) return;
    area.current.scrollLeft = drag.current.x - e.clientX;
    area.current.scrollTop = drag.current.y - e.clientY;
  };
  const onUp = () => {
    drag.current = null;
  };

  return createPortal(
    <div className="flow-viewer" role="dialog" aria-modal="true" aria-label={`Fluxo ${flow.title}`}>
      <header>
        <strong>{flow.title}</strong>
        <button className="btn small" onClick={() => change(1 / 1.5)} aria-label="Diminuir">−</button>
        <button className="btn small" onClick={() => change(1.5)} aria-label="Aumentar">+</button>
        <button className="btn small" onClick={() => setZoom(null)}>Ajustar</button>
        <button className="btn small" onClick={() => setZoom(1)}>Tamanho real</button>
        <button ref={closeRef} className="btn small" onClick={onClose}>Fechar</button>
      </header>
      <div className={`flow-area ${zoom ? 'zoomed' : ''}`} ref={area} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
        <img src={image.src} alt={`Diagrama BPMN do processo ${flow.title}`} style={zoom ? { width: image.w * zoom } : undefined} draggable={false} />
      </div>
    </div>,
    document.body
  );
}

export default function FlowImage({ repo, flow }) {
  const [state, setState] = useState({});
  const [open, setOpen] = useState(false);
  const url = `/api/projects/${repo}/raw/${flow.image.split('/').map(encodeURIComponent).join('/')}`;

  useEffect(() => {
    let alive = true;
    crop(url).then(
      (image) => alive && setState({ image }),
      () => alive && setState({ error: true })
    );
    return () => {
      alive = false;
    };
  }, [url]);

  return (
    <figure className="flow-figure">
      {state.image ? (
        <button onClick={() => setOpen(true)} aria-label={`Ampliar o fluxo ${flow.title}`}>
          <img src={state.image.src} width={state.image.w} height={state.image.h} alt={`Diagrama BPMN do processo ${flow.title}`} />
        </button>
      ) : (
        <p className="muted">{state.error ? 'Não consegui carregar a imagem deste fluxo.' : 'Desenrolando o fluxo…'}</p>
      )}
      <figcaption>{flow.title}{state.image && <span className="muted"> · clique para ampliar</span>}</figcaption>
      {open && <FlowViewer flow={flow} image={state.image} onClose={() => setOpen(false)} />}
    </figure>
  );
}
