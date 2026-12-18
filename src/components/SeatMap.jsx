import { SEAT_LAYOUTS } from '../../shared/seats.js';

// Denah kursi. Dipakai di halaman Pilih Kursi (interaktif) dan di kartu kelas beranda (mini).
export default function SeatMap({ classCode, taken = [], selected = [], onToggle, mini = false }) {
  const layout = SEAT_LAYOUTS[classCode];
  if (!layout) return null;
  const takenSet = new Set(taken);
  const rows = Array.from({ length: layout.rows }, (_, i) => i + 1);
  const bed = classCode === 'SLP';

  if (mini) {
    const shown = bed ? rows.slice(0, 3) : rows.slice(0, 5);
    return (
      <div className="seatmap-mini" aria-hidden="true">
        <div className="seatmap-mini-head">
          <span className="mono-caps">Depan</span>
          <span className="seatmap-mini-driver" />
        </div>
        <div className="seatmap-mini-grid">
          {shown.map((r) => (
            <div key={r} className="seatmap-mini-row">
              {layout.cols.map((c, i) => (c ? <span key={c} className={bed ? 'mini-seat is-bed' : 'mini-seat'} /> : <span key={`a${i}`} className="mini-aisle" />))}
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="seatmap" role="group" aria-label="Denah kursi">
      <div className="seatmap-head">
        <span className="seatmap-tag">PINTU</span>
        <span className="seatmap-tag is-driver">SOPIR</span>
      </div>
      <div className="seatmap-body">
        {rows.map((r) => (
          <div key={r} className="seatmap-row">
            <span className="seatmap-rownum">{String(r).padStart(2, '0')}</span>
            {layout.cols.map((c, i) => {
              if (!c) return <span key={`a${i}`} className="seatmap-aisle" />;
              const id = `${r}${c}`;
              const isTaken = takenSet.has(id);
              const isMine = selected.includes(id);
              return (
                <button
                  key={id}
                  type="button"
                  className={`seat${bed ? ' is-bed' : ''}${isTaken ? ' is-taken' : ''}${isMine ? ' is-mine' : ''}`}
                  disabled={isTaken || !onToggle}
                  aria-pressed={isMine}
                  aria-label={`Kursi ${id}${isTaken ? ', sudah dipesan' : isMine ? ', pilihan kamu' : ', tersedia'}`}
                  onClick={() => onToggle?.(id)}
                >
                  {id}
                </button>
              );
            })}
          </div>
        ))}
        {classCode !== 'EKO' && (
          <div className="seatmap-row">
            <span className="seatmap-rownum" />
            <span className="seatmap-toilet">TOILET</span>
          </div>
        )}
      </div>
    </div>
  );
}
