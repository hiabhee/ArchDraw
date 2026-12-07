import { createInterface } from 'node:readline/promises';

/** Ask once when a map is first drawn; return null when the user skips or input is non-interactive. */
export async function chooseAgent(available, preferred, { input = process.stdin, output = process.stdout } = {}) {
  const choices = ['codex', 'claude'].filter((name) => available.includes(name));
  if (!choices.length || !input.isTTY || !output.isTTY) return null;
  const selected = choices.includes(preferred) ? preferred : choices[0];
  const options = [...choices, 'skip'];
  output.write('\nWhich coding agent should draw the map?\n');
  for (const [index, name] of options.entries()) {
    const label = name === 'skip' ? 'Skip for now' : name === 'codex' ? 'Codex' : 'Claude Code';
    output.write(`  ${index + 1}) ${label}${name === selected ? ' (default)' : ''}\n`);
  }
  const readline = createInterface({ input, output });
  try {
    const answer = (await readline.question(`Choose 1-${options.length} [${options.indexOf(selected) + 1}]: `)).trim();
    if (!answer) return selected;
    const index = Number(answer) - 1;
    return Number.isInteger(index) && index >= 0 && index < options.length ? options[index] === 'skip' ? null : options[index] : null;
  } finally {
    readline.close();
  }
}
