import { useEffect, useState } from 'react';

export default function Screenshots({ shots, onOpen }) {
  const [open, setOpen] = useState(null);
  const [broken, setBroken] = useState(() => new Set());
  const visible = shots.filter((s) => !broken.has(s.url));

  useEffect(() => {
    if (open === null) return;
    const onKey = (e) => {
      if (e.key === 'ArrowRight') setOpen((i) => (i + 1) % visible.length);
      if (e.key === 'ArrowLeft') setOpen((i) => (i - 1 + visible.length) % visible.length);
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(null);
      }
    };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [open, visible.length]);

  if (!visible.length)
    return (
      <div className="empty small">
        Nenhum print encontrado. Adicione imagens em uma pasta <code>screenshots/</code> do repositório, no README ou no campo <code>screenshots</code> do <code>projects.json</code>.
      </div>
    );

  return (
    <>
      <div className="gallery">
        {visible.map((s, i) => (
          <figure key={s.url} onClick={() => { onOpen(); setOpen(i); }}>
            <img src={s.url} alt={s.caption} loading="lazy" onError={() => setBroken((b) => new Set(b).add(s.url))} />
            <figcaption>{s.caption}</figcaption>
          </figure>
        ))}
      </div>
      {open !== null && visible[open] && (
        <div className="lightbox" onClick={() => setOpen(null)}>
          <img src={visible[open].url} alt={visible[open].caption} onClick={(e) => e.stopPropagation()} />
          <div className="lightbox-caption">
            {visible[open].caption} · {open + 1}/{visible.length}
          </div>
          {visible.length > 1 && (
            <>
              <button className="lb-nav prev" onClick={(e) => { e.stopPropagation(); setOpen((open - 1 + visible.length) % visible.length); }}>‹</button>
              <button className="lb-nav next" onClick={(e) => { e.stopPropagation(); setOpen((open + 1) % visible.length); }}>›</button>
            </>
          )}
        </div>
      )}
    </>
  );
}
