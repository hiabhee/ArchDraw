import { C, FONT, MONO, T } from "../theme";
import { ramp, useT } from "../ease";
import { SaasBackground } from "../components/Saas";

const command = "npx archdraw-live";
const output = [
  [4.45, "Setting up a live map for acme-shop…"],
  [4.95, "✓ Project created", "link saved in ~/.archdraw/projects.json"],
  [5.4, "✓ Claude Code connected", "hooks in ~/.claude/settings.json"],
  [5.9, "✓ Codex hooks configured", "review in Settings > Hooks or /hooks"],
  [6.9, "Codex is reading your code (read-only) to draw the map."],
  [8.2, "Your live map is open in the browser."],
  [8.7, "Next: start Claude Code or Codex in this folder."],
] as const;

export function SetupTerminal({
  seconds,
  dark = false,
}: {
  seconds: number;
  dark?: boolean;
}) {
  const typed = Math.max(0, Math.floor((seconds - 0.18) * 11));
  const cursor = (
    <span style={{ opacity: 0.55 + 0.45 * Math.cos(seconds * 12) }}>▍</span>
  );
  const enter = ramp(seconds, -0.25, 0.46);
  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        fontFamily: FONT,
        color: dark ? T.ink : C.ink,
      }}
    >
      {!dark && <SaasBackground t={seconds * 30 + 400} />}
      <div
        style={{
          position: "relative",
          textAlign: "center",
          marginTop: 60,
          fontSize: 104,
          fontWeight: 700,
          letterSpacing: -5,
        }}
      >
        <span style={{ color: dark ? "#75efd0" : C.blue }}>One</span> command.
      </div>
      <div
        style={{
          position: "relative",
          textAlign: "center",
          marginTop: 8,
          fontSize: 37,
          fontWeight: 500,
          color: dark ? "#b5c1cf" : C.inkSoft,
        }}
      >
        Run it in your project folder. No ArchDraw account required.
      </div>
      <div
        style={{
          position: "absolute",
          left: 220,
          top: 296,
          width: 1480,
          height: 702,
          borderRadius: 24,
          overflow: "hidden",
          background: T.panel,
          border: "2px solid " + T.lineStrong,
          boxShadow: "0 30px 80px #0005",
          transform: "translateY(" + (1 - enter) * 38 + "px)",
        }}
      >
        <div
          style={{
            height: 64,
            display: "flex",
            alignItems: "center",
            gap: 12,
            padding: "0 26px",
            background: T.card,
            borderBottom: "1px solid " + T.line,
          }}
        >
          {["#ff5f57", "#febc2e", "#28c840"].map((color) => (
            <span
              key={color}
              style={{
                background: color,
                width: 18,
                height: 18,
                borderRadius: "50%",
              }}
            />
          ))}
          <span
            style={{
              position: "absolute",
              width: "100%",
              left: 0,
              textAlign: "center",
              fontSize: 24,
              color: T.muted,
            }}
          >
            acme-shop — zsh
          </span>
        </div>
        <div
          style={{
            padding: "28px 42px",
            fontFamily: MONO,
            fontSize: 30,
            lineHeight: "45px",
            color: T.ink,
            whiteSpace: "pre",
          }}
        >
          <div>
            <span style={{ color: T.muted }}>~/code/acme-shop</span>{" "}
            <span style={{ color: C.blue }}>$ </span>
            <strong>{command.slice(0, typed)}</strong>
            {seconds < 2 && cursor}
          </div>
          <div style={{ marginTop: 13, opacity: ramp(seconds, 1.95, 2.2) }}>
            <div>Which coding agent should draw the map?</div>
            <div style={{ color: seconds >= 4 ? "#34d399" : T.ink }}>
              {" "}
              1) Codex (default)
            </div>
            <div> 2) Claude Code</div>
            <div> 3) Skip for now</div>
            <div>Choose 1-3 [1]: {seconds >= 4 ? "1" : cursor}</div>
          </div>
          {output.map(([at, text, note]) => {
            const p = ramp(seconds, at, at + 0.26);
            return (
              <div
                key={text}
                style={{
                  opacity: p,
                  transform: "translateY(" + (1 - p) * 7 + "px)",
                  color: note ? "#34d399" : at >= 8 ? T.ink : T.inkSoft,
                  fontWeight: at === 8.2 ? 600 : 400,
                }}
              >
                {text}
                {note && <span style={{ color: "#a5a7ac" }}> ({note})</span>}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export const CommandScene = () => <SetupTerminal seconds={useT() / 30} />;
