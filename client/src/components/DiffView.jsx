import { useState } from 'react';

function parse(patch) {
  let oldN = 0;
  let newN = 0;
  return patch.split('\n').map((line) => {
    const hunk = line.match(/^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/);
    if (hunk) {
      oldN = Number(hunk[1]);
      newN = Number(hunk[2]);
      return { kind: 'hunk', text: line };
    }
    if (line.startsWith('+')) return { kind: 'add', text: line.slice(1), n: newN++ };
    if (line.startsWith('-')) return { kind: 'del', text: line.slice(1), o: oldN++ };
    if (line.startsWith('\\')) return { kind: 'meta', text: line };
    return { kind: 'ctx', text: line.slice(1), o: oldN++, n: newN++ };
  });
}

export function FileDiff({ file, defaultOpen = false }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className={`file-diff ${open ? 'open' : ''}`}>
      <button className="file-diff-head" onClick={() => setOpen((o) => !o)}>
        <span className="chev">{open ? '▾' : '▸'}</span>
        <span className={`status status-${file.status}`}>{file.statusLabel}</span>
        <span className="file-name" title={file.filename}>
          {file.previousFilename && file.previousFilename !== file.filename ? `${file.previousFilename} → ` : ''}
          {file.filename}
        </span>
        <span className="area-tag">{file.areaLabel}</span>
        <span className="add">+{file.additions}</span>
        <span className="del">−{file.deletions}</span>
      </button>
      {open && (
        <div className="file-diff-body">
          {file.note && <div className="diff-note">{file.note}</div>}
          {file.patch && (
            <table className="diff">
              <tbody>
                {parse(file.patch).map((l, i) => (
                  <tr key={i} className={`dl-${l.kind}`}>
                    <td className="ln">{l.o ?? ''}</td>
                    <td className="ln">{l.n ?? ''}</td>
                    <td className="sign">{l.kind === 'add' ? '+' : l.kind === 'del' ? '−' : ''}</td>
                    <td className="code">{l.text || ' '}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {file.truncated && <div className="diff-note">Diferenças cortadas para manter a página leve.</div>}
        </div>
      )}
    </div>
  );
}
