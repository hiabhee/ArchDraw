import { AbsoluteFill, Img, staticFile } from "remotion";
import { MONO } from "./theme";

const sessions = [
  [
    "Otter",
    "#3b82f6",
    "Claude Code",
    "Fix refund rounding",
    "payments/refund.ts",
    "fix/refund-rounding",
  ],
  [
    "Fox",
    "#ec4899",
    "Codex",
    "Guest checkout",
    "orders/guest.ts",
    "feat/guest-checkout",
  ],
  [
    "Owl",
    "#10b981",
    "Codex",
    "Shorter session TTL",
    "auth/session.ts",
    "chore/session-ttl",
  ],
  [
    "Lynx",
    "#f97316",
    "Claude Code",
    "Refund worker",
    "workers/refunds/index.ts",
    "feat/refund-worker",
  ],
  [
    "Heron",
    "#06b6d4",
    "Claude Code",
    "Search ranking",
    "search/index.ts",
    "feat/search-ranking",
  ],
];
const smooth = (x: number) => {
  const u = Math.min(1, Math.max(0, x));
  return u * u * (3 - 2 * u);
};
export function Terminals({ t }: { t: number }) {
  const focus = smooth((t - 3.6) / 0.6);
  return (
    <AbsoluteFill>
      {sessions.map(([name, color, tool, task, file, branch], i) => {
        const age = t - i * 0.34,
          enter = smooth(age / 0.45);
        const lines = [
          "› " + task,
          "  Reading " + file,
          "  " + (i === 2 ? "Checking session expiry…" : "Applying changes…"),
          "  " +
            (i === 0
              ? "Allow test run?"
              : i === 1
                ? "Waiting for input"
                : "Running checks…"),
        ];
        return (
          <div
            key={name}
            style={{
              position: "absolute",
              width: 550,
              height: 292,
              left: [62, 665, 1268, 356, 964][i],
              top: i < 3 ? 259 : 629,
              background: "#090d13",
              border: "2px solid #39404c",
              boxShadow: "0 20px 54px #0008",
              borderRadius: 19,
              overflow: "hidden",
              opacity: enter,
              transform:
                "translateY(" +
                (1 - enter) * 85 +
                "px) rotate(" +
                [-2, 1, 2, 1, -1][i] * focus +
                "deg)",
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 15,
                padding: "16px 24px",
                background: "#1b212a",
                fontSize: 25,
                fontWeight: 600,
              }}
            >
              <Img
                src={staticFile(tool === "Codex" ? "codex.png" : "claude.png")}
                style={{ width: 36, height: 36, borderRadius: 9 }}
              />
              {tool}
              <span style={{ color }}>● {name}</span>
              <span style={{ marginLeft: "auto", color: "#76808b" }}>•••</span>
            </div>
            <div
              style={{
                fontFamily: MONO,
                fontSize: 21,
                padding: "14px 24px",
                lineHeight: 1.75,
              }}
            >
              <div style={{ color }}>⑂ {branch}</div>
              {lines.map((line, j) => (
                <div
                  key={j}
                  style={{
                    whiteSpace: "pre",
                    color: j === 0 ? "white" : j === 3 ? "#ffc567" : "#a5b4c7",
                  }}
                >
                  {line.slice(
                    0,
                    Math.max(0, Math.floor((age - 0.3 - j * 0.86) * 35)),
                  )}
                </div>
              ))}
            </div>
          </div>
        );
      })}
      <div
        style={{
          textAlign: "center",
          marginTop: 95,
          opacity: smooth(Math.abs(t - 3.8) / 0.36),
          transform:
            "translateY(" +
            (t < 3.8 ? -1 : 1) * 18 * (1 - smooth(Math.abs(t - 3.8) / 0.36)) +
            "px)",
          fontSize: 71,
          fontWeight: 650,
          letterSpacing: -3,
        }}
      >
        {t < 3.8 ? "Five terminals. Five agents." : "Who’s changing what?"}
      </div>
    </AbsoluteFill>
  );
}

const cards = [
  [232, 401, "Mobile app", "iOS + Android"],
  [232, 538, "Web app", "Next.js storefront"],
  [802, 469, "API gateway", "routing + rate limits"],
  [1190, 332, "Orders", "cart and checkout"],
  [1190, 469, "Payments", "charges + refunds"],
  [1190, 606, "Auth", "sessions + OAuth"],
  [1782, 117, "Email worker", "receipts + alerts"],
  [1782, 254, "Search indexer", "product catalog"],
  [1782, 478, "Postgres", "orders, users"],
  [1782, 615, "Stripe", "payments API"],
  [1782, 752, "Redis", "sessions + cache"],
  [1190, 831, "Refund worker", "refund jobs"],
] as const;
const groups = [
  [63, 301, 406, 314, "Clients"],
  [633, 232, 795, 451, "API"],
  [1613, 17, 406, 315, "Workers"],
  [1613, 378, 406, 452, "Data and services"],
] as const;
const edges = [
  ["M382 401H541Q571 401 571 431V439Q571 469 601 469H651", 455, 401, "HTTPS"],
  ["M382 538H541Q571 538 571 508V499Q571 469 601 469H651", 455, 538, "HTTPS"],
  ["M952 469H965Q989 469 989 445V357Q989 332 1014 332H1039"],
  ["M952 469H1039"],
  ["M952 469H965Q989 469 989 493V581Q989 606 1014 606H1039"],
  [
    "M1341 332H1398Q1428 332 1428 302V147Q1428 117 1458 117H1630",
    1544,
    117,
    "jobs",
  ],
  [
    "M1341 332H1414Q1444 332 1444 302V284Q1444 254 1474 254H1630",
    1540,
    254,
    "index",
  ],
  ["M1341 332H1752Q1782 332 1782 362V430", 1547, 332, "writes"],
  [
    "M1341 469H1456Q1486 469 1486 499V585Q1486 615 1516 615H1630",
    1486,
    543,
    "charges",
  ],
  [
    "M1341 606H1456Q1486 606 1486 636V722Q1486 752 1516 752H1630",
    1486,
    681,
    "sessions",
  ],
  [
    "M1341 469H1370Q1390 469 1390 489V805Q1390 831 1364 831H1341",
    1390,
    772,
    "jobs",
  ],
] as const;
type Point = [number, number];
function walk(points: Point[], progress: number) {
  const n = smooth(progress) * (points.length - 1),
    i = Math.min(Math.floor(n), points.length - 2);
  return points[i].map((v, j) => v + (points[i + 1][j] - v) * (n - i));
}
export function LiveAtlas({ t }: { t: number }) {
  const intro = t < 20,
    a = Math.max(0, intro ? t - 7 : t - 29);
  const published = t >= 40.3,
    wait = !intro && a >= 5 && a < 10,
    done = wait && a >= 6;
  const history = smooth((t - 45) / 1.15);
  const zoom =
    1 +
    0.23 * smooth((a - 1) / 2) * (1 - smooth((a - 4) / 1.2)) +
    0.28 * history;
  const positions = [
    walk(
      [
        [1190, 536],
        [1341, 469],
        [1486, 469],
        [1486, 615],
        [1782, 685],
      ],
      intro ? 0 : (a - 12) / 2,
    ),
    walk(
      [
        [232, 605],
        [382, 538],
        [571, 538],
        [571, 469],
        [802, 469],
        [989, 469],
        [989, 332],
        [1190, 399],
      ],
      (a - 0.3) / 2.65,
    ),
    walk(
      [
        [1190, 675],
        [1341, 606],
        [1486, 606],
        [1486, 752],
        [1782, 819],
      ],
      (a - 2) / 2,
    ),
    walk(
      [
        [1782, 182],
        [1428, 117],
        [1428, 332],
        [1341, 469],
        [1476, 884],
        [1190, 898],
      ],
      a < 10.2
        ? 0.713 * smooth((a - 1.3) / 3.5)
        : 0.713 + 0.287 * smooth((a - 10.2) / 1.55),
    ),
    [1782, 318],
  ];
  const targets = [
    a >= 14 ? 9 : 4,
    a >= 2.95 ? 3 : 1,
    a >= 4 ? 10 : 5,
    published ? 11 : a < 1.3 ? 6 : -1,
    7,
  ];
  const statuses = [
    wait ? "needs you" : a >= 14 ? "reading files…" : "writing code…",
    done ? "your turn" : a < 0.3 ? "reading files…" : "writing code…",
    "reading files…",
    "writing code…",
    a > 4 ? "idle" : "writing code…",
  ];
  return (
    <AbsoluteFill style={{ background: "#101318" }}>
      <AbsoluteFill
        style={{
          backgroundImage:
            "linear-gradient(#ffffff09 1px,transparent 1px),linear-gradient(90deg,#ffffff09 1px,transparent 1px)",
          backgroundSize: "30px 30px",
        }}
      />
      <svg
        viewBox="0 -65 2046 1151"
        width="1920"
        height="1080"
        style={{
          transformOrigin: "55% 50%",
          transform: "translateX(" + -355 * history + "px) scale(" + zoom + ")",
          fontSize: 18,
        }}
      >
        <defs>
          <linearGradient id="steel" x2="1" y2=".2">
            <stop stopColor="#3a3e43" />
            <stop offset=".48" stopColor="#1e2228" />
            <stop offset="1" stopColor="#181b21" />
          </linearGradient>
          <marker
            id="arrow"
            markerWidth="11"
            markerHeight="9"
            refX="10"
            refY="4.5"
            orient="auto"
          >
            <path d="M0 0L11 4.5L0 9Z" fill="#dce2ef" />
          </marker>
        </defs>
        {groups.map(([x, y, w, h, label], i) => (
          <g key={label}>
            <rect
              x={x}
              y={y}
              width={w}
              height={h}
              rx={20}
              fill={i ? "#1d325b66" : "#54311b66"}
              stroke={i ? "#284472" : "#67412a"}
              strokeDasharray="2 3"
            />
            <text x={x + 21} y={y + 36} fill="#c4cede" fontWeight="600">
              {label}
            </text>
          </g>
        ))}
        {edges.map(([d, x, y, label], i) =>
          i === 10 && !published ? null : (
            <g key={d}>
              <path
                d={d}
                fill="none"
                stroke="#e5e8ed"
                strokeWidth={1.6}
                strokeDasharray={[5, 6, 10].includes(i) ? "7 4" : undefined}
                markerEnd="url(#arrow)"
              />
              {label && (
                <g transform={`translate(${x} ${y})`}>
                  <rect
                    x={-label.length * 5 - 12}
                    y="-16"
                    width={label.length * 10 + 24}
                    height="32"
                    rx="6"
                    stroke="#384151"
                    fill="#101318"
                  />
                  <text
                    y="6"
                    textAnchor="middle"
                    fill="white"
                    fontFamily={MONO}
                    fontSize="16"
                  >
                    {label}
                  </text>
                </g>
              )}
            </g>
          ),
        )}
        {cards.map(([x, y, label, sub], i) => {
          if (i === 11 && !published) return null;
          const color = sessions[targets.indexOf(i)]?.[1];
          return (
            <g
              key={label}
              transform={`translate(${x} ${y})`}
              opacity={i === 11 ? smooth((t - 40.3) / 0.55) : 1}
            >
              {color && (
                <rect
                  x="-142"
                  y="-51"
                  width="284"
                  height="102"
                  rx="17"
                  fill="none"
                  stroke={color}
                  strokeWidth="2.4"
                  style={{ filter: "drop-shadow(0 0 12px " + color + ")" }}
                />
              )}
              <rect
                x="-136"
                y="-45"
                width="272"
                height="90"
                rx="17"
                fill="url(#steel)"
                stroke="#575d65"
                strokeWidth="1.5"
                style={{ filter: "drop-shadow(0 8px 7px #0009)" }}
              />
              {color && (
                <circle
                  cx="139"
                  cy="-47"
                  r="6"
                  stroke="#080a11"
                  strokeWidth="2"
                  fill={color}
                />
              )}
              <g textAnchor="middle">
                <text
                  fill="#e9edf5"
                  y="-2"
                  fontWeight="600"
                  fontSize="26"
                  letterSpacing="-.8"
                >
                  {label}
                </text>
                <text fill="#9aaac1" y="25">
                  {sub}
                </text>
              </g>
            </g>
          );
        })}
        {a > 4.5 && !published && (
          <g opacity={smooth((a - 4.5) / 0.45) * smooth((40.3 - t) / 0.5)}>
            <path
              d="M1210 536L1476 804"
              stroke="#ff9900"
              strokeDasharray="4 7"
              opacity=".55"
            />
            <rect
              x="1391"
              y="804"
              width="171"
              height="60"
              rx="12"
              fill="#302416"
              stroke="#ff9900"
              strokeWidth="2"
              strokeDasharray="8 5"
            />
            <text
              x="1476"
              y="827"
              textAnchor="middle"
              fill="#ff9900"
              fontSize="13"
            >
              NEW CODE
            </text>
            <text
              x="1476"
              y="849"
              fill="white"
              textAnchor="middle"
              fontSize="15"
            >
              workers/refunds/
            </text>
          </g>
        )}
        {positions.map(([x, y], i) => {
          const [name, color, , task] = sessions[i],
            flag = (i === 0 && wait) || (i === 1 && done),
            idle = statuses[i] === "idle";
          const side =
            smooth((110 - Math.abs(x - 1190)) / 110) * smooth((610 - y) / 74);
          const delta = -132 * side;
          const phase = (t * 1.6 + i * 0.33) % 1;
          return (
            <g
              key={name}
              transform={`translate(${x} ${y + Math.sin(t * 5 + i) * 2})`}
              opacity={i === 4 ? 1 - 0.58 * smooth((a - 4) / 0.5) : 1}
            >
              {!idle && !flag && (
                <text
                  x="12"
                  y={
                    -12 -
                    50 * (statuses[i].startsWith("reading") ? 1 - phase : phase)
                  }
                  fill={color}
                  fontFamily={MONO}
                  opacity={Math.sin(phase * Math.PI)}
                >
                  {"{}"}
                </text>
              )}
              <path
                d="M0 -16L5 -5L16 -5L8 3L11 14L0 8L-11 14L-8 3L-16 -5L-5 -5Z"
                fill={color}
                style={{ filter: "drop-shadow(0 0 10px " + color + ")" }}
              />
              {flag && (
                <g
                  opacity={smooth((a - 5 - i) / 0.32) * smooth((10 - a) / 0.32)}
                >
                  <path d="M13 4V-46" stroke="white" strokeWidth="2" />
                  <path
                    d="M14 -46L40 -38L14 -29Z"
                    fill={i ? color : "#ffad10"}
                  />
                </g>
              )}
              {idle && (
                <text x="11" y="-24" fill="white">
                  z
                </text>
              )}
              <g
                transform={`translate(${delta} ${24 - 38 * side})`}
                textAnchor="middle"
                fontSize="16"
                fontWeight="600"
              >
                <rect
                  x="-104"
                  width="208"
                  height="28"
                  rx="14"
                  fill="#10141bee"
                  stroke={color}
                />
                <text y="20" fill="#eee">
                  {name} ·{" "}
                  <tspan fill={flag && i === 0 ? "#ffa400" : color}>
                    {statuses[i]}
                  </tspan>
                </text>
                {!idle && (
                  <>
                    <rect
                      x={261 * side - 91}
                      y={31 - 30 * side}
                      width="182"
                      height="25"
                      rx="6"
                      fill="#101318ed"
                    />
                    <text
                      x={261 * side}
                      y={49 - 29 * side}
                      fill="#d7dae1"
                      fontSize="15"
                    >
                      {task}
                    </text>
                  </>
                )}
              </g>
            </g>
          );
        })}
      </svg>
      <div
        style={{
          position: "absolute",
          top: 21,
          opacity: [34, 35, 39, 40.3].reduce(
            (v, at) => Math.min(v, smooth(Math.abs(t - at) / 0.23)),
            1,
          ),
          alignSelf: "center",
          background: "#090a0bf5",
          border: "1px solid #424448",
          borderRadius: 20,
          padding: "15px 26px",
          fontSize: 23,
          fontWeight: 600,
        }}
      >
        {wait ? (
          <>
            <span style={{ color: "#ffbd13" }}>Needs you · {done ? 2 : 1}</span>
            <span style={{ marginLeft: 22, color: "#438bff" }}>
              ●{" "}
            </span>Otter <span style={{ color: "#ffbd13" }}>permission</span> ·
            Payments {Math.floor(a - 5)}s
            {done && (
              <>
                <span style={{ marginLeft: 22, color: "#ec4899" }}>● </span>Fox
                your turn · Orders {Math.floor(a - 6)}s
              </>
            )}
          </>
        ) : published ? (
          "Map updated  ·  + Refund worker"
        ) : intro ? (
          "ArchDraw  /  Live map"
        ) : (
          "● Live  ·  5 sessions"
        )}
      </div>
      {t >= 44 && (
        <svg
          style={{
            position: "absolute",
            left: 1470 - 355 * smooth(t - 44) - 355 * history,
            top: 680 - 176 * smooth(t - 44),
            opacity: smooth((t - 44) / 0.25) * (1 - history),
          }}
          width="48"
          height="48"
        >
          <path
            d="M2 2L39 21L22 23L16 41Z"
            fill="white"
            stroke="black"
            strokeWidth="2"
          />
        </svg>
      )}
      {history > 0 && (
        <div
          style={{
            position: "absolute",
            right: 60,
            top: 226,
            width: 525,
            padding: 46,
            background: "#11151cf9",
            border: "2px solid #3e4650",
            borderRadius: 26,
            opacity: history,
            transform: "translateX(" + (1 - history) * 180 + "px)",
            boxShadow: "0 24px 60px #000a",
            fontSize: 26,
            lineHeight: 1.7,
          }}
        >
          <div style={{ color: "#a2afc2" }}>Component history</div>
          <b style={{ fontSize: 48 }}>Payments</b>
          {[
            [0, "Fix refund rounding", "payments/refund.ts", "Just now"],
            [3, "Refund worker", "payments/jobs.ts", "3 min ago"],
          ].map(([idx, intent, file, time]) => (
            <div
              key={file}
              style={{
                marginTop: 26,
                borderTop: "1px solid #36404d",
                paddingTop: 22,
              }}
            >
              <span style={{ color: sessions[+idx][1] }}>
                ● {sessions[+idx][0]}
              </span>{" "}
              · Claude Code {time}
              <div>{intent}</div>
              <div style={{ color: "#a2afc2", fontFamily: MONO, fontSize: 22 }}>
                {file}
              </div>
            </div>
          ))}
        </div>
      )}
    </AbsoluteFill>
  );
}
