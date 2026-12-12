export function WebGLFallbackBackdrop() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden bg-[#020308]"
    >
      <div
        className="absolute inset-0 opacity-85"
        style={{
          background:
            "radial-gradient(ellipse 68% 54% at 64% 46%, rgba(37, 99, 235, 0.22), rgba(139, 92, 246, 0.10) 45%, rgba(2, 3, 8, 0) 76%)",
        }}
      />
      <svg viewBox="0 0 1200 800" className="absolute inset-0 h-full w-full opacity-75" fill="none">
        <defs>
          <linearGradient
            id="ff-fb-edge"
            x1="400"
            y1="120"
            x2="960"
            y2="620"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.9" />
            <stop offset="50%" stopColor="#3b82f6" stopOpacity="0.7" />
            <stop offset="100%" stopColor="#8b5cf6" stopOpacity="0.85" />
          </linearGradient>
        </defs>
        <g transform="translate(650, 330)">
          {[0, 1, 2].map((col) =>
            [0, 1, 2].map((row) => {
              const x = (col - 1) * 118 + (row - 1) * 28;
              const y = (row - 1) * 92 - (col - 1) * 24;
              return (
                <g key={`${col}-${row}`} transform={`translate(${x}, ${y})`}>
                  <polygon
                    points="0,-48 42,-24 42,24 0,48 -42,24 -42,-24"
                    fill="rgba(5, 8, 18, 0.88)"
                    stroke="url(#ff-fb-edge)"
                    strokeWidth="1.2"
                  />
                  <path
                    d="M0 -48V0M0 0L42 -24M0 0L-42 -24M0 0V48"
                    stroke="url(#ff-fb-edge)"
                    strokeWidth="0.9"
                    strokeOpacity="0.55"
                  />
                </g>
              );
            }),
          )}
          <circle
            cx="0"
            cy="0"
            r="245"
            stroke="#38bdf8"
            strokeOpacity="0.18"
            strokeDasharray="6 10"
          />
          <circle
            cx="0"
            cy="0"
            r="300"
            stroke="#8b5cf6"
            strokeOpacity="0.14"
            strokeDasharray="3 12"
          />
        </g>
      </svg>
    </div>
  );
}
