import { SetupTerminal } from "./scenes/CommandScene";
import { LiveAtlas, Terminals } from "./LiveAtlas";
import {
  AbsoluteFill,
  Img,
  Sequence,
  staticFile,
  useCurrentFrame,
} from "remotion";
import { Audio } from "@remotion/media";
import { FONT, MONO } from "./theme";

const mint = "#75efd0",
  orange = "#ff9970",
  blue = "#82baff",
  muted = "#a2afc2";
const box = {
  background: "#101721",
  border: "2px solid #304050",
  borderRadius: 24,
  padding: 40,
};
const row: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 22,
};
const ease = (x: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3);
const icon = (i: number, size = 56) => (
  <Img
    src={staticFile(["claude.png", "codex.png", "archdraw.svg"][i])}
    style={{ width: size, height: size, borderRadius: size * 0.24 }}
  />
);
const names = ["Claude Code", "Codex"];
const tasks = ["Fix refund rounding", "Add guest checkout"];
const cuts = [0, 4, 7, 13, 18, 24, 29, 34, 39, 44, 47, 51, 55];
const headings = [
  "Two agents. Two terminals.",
  "Where are they working?",
  "Meet ArchDraw",
  "Run this in your project folder",
  "Choose who draws the map",
  "Give each agent a task",
  "See edits as they happen",
  "Claude needs your permission",
  "Follow the checkout request",
  "Inside Payments",
  "Payments history",
  "Works with both agents",
  "One live map.",
];
export const Film = () => {
  const t = useCurrentFrame() / 30;
  const scenes = [0, 2, 3, 5, 6, 11, 12];
  const blend = (seconds: number) =>
    (1 - Math.cos(Math.PI * Math.min(1, Math.max(0, seconds / 0.9 + 0.5)))) / 2;
  return (
    <AbsoluteFill
      style={{
        fontFamily: FONT,
        color: "#f6f8fc",
        background: "#101318",
        fontSize: 32,
      }}
    >
      <Audio src={staticFile("music.mp3")} volume={0.12 * ease((60 - t) / 2)} />
      <Audio src={staticFile("launch-sfx.wav")} />
      {[0, 7, 13, 24, 29, 34, 39, 44, 51].map((start) => (
        <Sequence key={start} from={start * 30} layout="none">
          <Audio volume={0.85} src={staticFile("line-" + start + ".mp3")} />
        </Sequence>
      ))}
      <AbsoluteFill
        style={{
          backgroundImage:
            "linear-gradient(#ffffff09 1px,transparent 1px), linear-gradient(90deg,#ffffff09 1px,transparent 1px)",
          backgroundSize: "30px 30px",
          backgroundPosition: t * 2 + "px 0",
        }}
      />
      <AbsoluteFill
        style={{ alignItems: "center", opacity: ease((60 - t) / 0.35) }}
      >
        {scenes.map((k, index) => {
          const start = cuts[k],
            stop = cuts[scenes[index + 1]] ?? 61;
          if (t < start - 0.45 || t >= stop + 0.45) return null;
          const enter = index === 0 ? 1 : blend(t - start),
            exit = blend(t - stop);
          const s = Math.max(0, t - start),
            end = k === 12;
          const atlas = k === 2 || k === 6;
          return (
            <AbsoluteFill
              key={k}
              style={{
                alignItems: "center",
                opacity: enter * enter * (1 - exit) * (1 - exit),
                transform:
                  "translateY(" +
                  ((1 - enter) * 24 - exit * 24) +
                  "px) scale(" +
                  (1 + (1 - enter) * 0.028 - exit * 0.028) +
                  ")",
              }}
            >
              {k === 0 ? (
                <Terminals t={t} />
              ) : k === 3 ? (
                <SetupTerminal seconds={t - start} dark />
              ) : atlas ? (
                <LiveAtlas t={t} />
              ) : (
                <>
                  {!end && (
                    <div style={{ ...row, marginTop: 72, fontWeight: 600 }}>
                      {icon(2, 54)}ArchDraw{" "}
                      <span
                        style={{ color: mint, fontFamily: MONO, fontSize: 23 }}
                      >
                        ● LIVE
                      </span>
                    </div>
                  )}
                  {end && (
                    <div
                      style={{
                        ...row,
                        marginTop: 245,
                        fontSize: 78,
                        fontWeight: 700,
                      }}
                    >
                      {icon(2, 116)}ArchDraw
                    </div>
                  )}
                  <div
                    style={{
                      fontWeight: 700,
                      fontSize: end ? 136 : 88,
                      letterSpacing: "-.055em",
                      marginTop: 60,
                    }}
                  >
                    {headings[k]}
                  </div>
                  {(k === 5 || k === 11) && (
                    <div style={{ ...row, gap: 50, marginTop: 150 }}>
                      {names.map((name, i) => {
                        const b = ease((t - start + 0.4 - i * 0.17) / 0.85);
                        return (
                          <div
                            key={name}
                            style={{
                              ...box,
                              width: k === 11 ? 480 : 670,
                              opacity: b,
                              transform:
                                "translateY(" +
                                (1 - b) * 80 +
                                "px) rotate(" +
                                (i ? 1 : -1) * 0 +
                                "deg)",
                              borderColor: i ? "#36537b" : "#794532",
                            }}
                          >
                            <div
                              style={{ ...row, fontSize: 44, fontWeight: 600 }}
                            >
                              {icon(i, 82)}
                              {name}
                            </div>
                            {k !== 11 && (
                              <div
                                style={{
                                  fontFamily: MONO,
                                  fontSize: 29,
                                  lineHeight: 2,
                                  marginTop: 50,
                                }}
                              >
                                <div>
                                  ›{" "}
                                  {tasks[i].slice(
                                    0,
                                    Math.floor(Math.max(0, s - i * 0.24) * 19),
                                  )}
                                </div>
                                <div
                                  style={{
                                    color: muted,
                                    opacity: ease((s - 1.65) / 0.4),
                                  }}
                                >
                                  Editing{" "}
                                  {i ? "orders/guest" : "payments/refund"}.ts
                                </div>
                                <div
                                  style={{
                                    color: i ? blue : orange,
                                    opacity: ease((s - 2.1) / 0.4),
                                  }}
                                >
                                  {["◐", "◓", "◑", "◒"][Math.floor(t * 5) % 4]}{" "}
                                  Running tests…
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {end && (
                    <div
                      style={{
                        ...box,
                        marginTop: 110,
                        fontFamily: MONO,
                        fontSize: 62,
                        color: mint,
                      }}
                    >
                      <span style={{ color: muted }}>$ </span>
                      npx archdraw-live {Math.floor(t * 2) % 2 ? "▏" : " "}
                    </div>
                  )}
                </>
              )}
            </AbsoluteFill>
          );
        })}
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
