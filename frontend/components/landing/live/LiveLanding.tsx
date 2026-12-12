import { LiveMapShot } from '../LiveMapShot';

import Link from 'next/link';
import Image from 'next/image';
import { body, display, mono } from '../fonts';
import { LiveAgentMark } from '@/components/canvas/LiveAgentMark';
import { LandingBootstrap } from '@/components/landing/LandingBootstrap';
import { LandingNav } from '@/components/landing/LandingNav';
import { LandingReveal } from '@/components/landing/LandingReveal';
import { Footer } from '@/components/landing/Footer';
import { LazyLiveMapHero } from './LazyLiveMapHero';
import { buildHeroGraphs } from './heroGraph';
import { CopyCommand } from './CopyCommand';
import { PlayOnView } from './PlayOnView';
import { MorphingTabs, Parallax, ScrollProgress, ScrollSteps, ScrollTilt, WordRise } from './ScrollFx';
import {
  AimVignette, ConstructionVignette, CoverageVignette, LevelsVignette, NeedsYouVignette, WatchLinkVignette,
} from './Vignettes';
import styles from './LiveLanding.module.css';
import { TUTORIALS } from '@/data/tutorials';
import { TEMPLATES } from '@/data/templates/index';
import { AGENT_SESSION_COLORS } from '@/lib/diagram/projects/liveActivity';
import { templateHeading, templateSlug } from '@/lib/site/templateCatalog';
import { tutorialHeading } from '@/lib/tutorial/tutorialArticle';

/** Home-page links into the two learning hubs: tutorials own "system design", templates own "architecture diagram". */
const HOME_TUTORIALS = ['chatgpt-architecture', 'whatsapp-architecture', 'netflix-architecture', 'uber-architecture', 'url-shortener-architecture', 'rate-limiter-architecture']
  .flatMap((id) => TUTORIALS.find((t) => t.id === id) ?? []);
const HOME_TEMPLATES = ['chatgpt', 'microservices', 'netflix', 'event_driven', 'ecommerce', 'serverless']
  .flatMap((id) => TEMPLATES.find((t) => t.id === id) ?? []);


export const LIVE_FAQS = [
  {
    question: 'Is it free? Do I need an account?',
    answer: 'It is free, and you don’t need an account to start. Sign in with Google or GitHub to keep a project and edit its diagram; you can keep two. Projects nobody saves are deleted after 30 days without activity.',
  },
  {
    question: 'Does it work on private repositories?',
    answer: 'Yes. Claude Code or Codex reads the repository locally to draw the map; the code is not sent to ArchDraw. ArchDraw receives the diagram and component paths, plus live activity such as session IDs, branches, activity types, and file paths. Prompts, commands, command output, file contents, and diffs are not sent to ArchDraw. The selected AI provider may receive code context under its own account and policies.',
  },
  {
    question: 'Which coding agents does it follow?',
    answer: 'Claude Code and Codex, through their hooks. Sessions started in a connected repository or its git worktrees appear on the map.',
  },
  {
    question: 'Does mapping use my Claude or Codex account?',
    answer: 'Yes. Choose Claude Code or Codex during setup; your selected CLI reads the repository in read-only mode and draws the overview. It usually takes one to three minutes. Ask for the detailed map when you need it. You can also skip mapping during setup and run it later.',
  },
  {
    question: 'Will it slow my agents down?',
    answer: 'No. Each report is a few file paths sent from a background process, so a slow network never blocks a session.',
  },
  {
    question: 'How do I disconnect a repository?',
    answer: 'Run npx -y archdraw-live stop in it. Sessions there stop reporting right away.',
  },
];

const FEATURES = [
  {
    title: 'Who needs you, in order',
    body: 'Permission requests first, longest wait first. The terminal tab says it too, and browser notifications are one click away.',
    art: <NeedsYouVignette />,
    wide: true,
  },
  {
    title: 'The Live Map',
    body: 'Watch your agents walk the codebase in real-time. See where they are, what they are editing, and when they are blocked.',
    art: <LiveMapShot />,
    wide: true,
  },
  {
    title: 'New code shows up before the map does',
    body: 'When an agent writes code no component owns, a dashed site appears next to the closest one. Update the map and it becomes a real box.',
    art: <ConstructionVignette />,
  },
  {
    title: 'Overview, then the detail',
    body: 'A one-screen overview of how the system works. Switch to Detailed to open every component into its modules and files.',
    art: <LevelsVignette />,
  },
  {
    title: 'See where a task is headed',
    body: 'Send a prompt and the session’s marker points at the part of the system it’s about. The prompt is matched on your machine and never sent.',
    art: <AimVignette />,
  },
  {
    title: 'Share it live',
    body: 'Send a read-only live map to a teammate or a client. They watch without signing in.',
    art: <WatchLinkVignette />,
  },
  {
    title: 'Know when the map drifts',
    body: 'Edits outside the map lower its coverage, so you know when it’s time to ask Claude to re-map.',
    art: <CoverageVignette />,
    wide: true,
  },
];

const TERMINAL: { text: string; kind?: 'cmd' | 'ok' | 'dim' | 'ask' | 'bold' }[] = [
  { text: '~/code/acme-shop $ npx -y archdraw-live', kind: 'cmd' },
  { text: 'Setting up a live map for acme-shop…' },
  { text: '✓ Project created (link saved in ~/.archdraw/projects.json, outside your repo)', kind: 'ok' },
  { text: '✓ Claude Code and Codex hooks configured', kind: 'ok' },
  { text: 'Choose Claude Code or Codex to read your code (read-only) and draw the overview: 1–3 minutes. Skip it with --no-map.', kind: 'dim' },
  { text: 'Your selected agent is reading your code (read-only) to draw the map.', kind: 'dim' },
  { text: '✓ Your agent mapped 14 components (the live map has updated)', kind: 'ok' },
  { text: '✓ Detailed map: 46 parts (switch to "Detailed" at the top of the live map)', kind: 'ok' },
  { text: 'Next: start Claude Code or Codex in this folder.', kind: 'bold' },
];

const STEPS = [
  {
    n: '01',
    title: 'Run one command in your repo',
    body: 'It opens your live map, configures Claude Code and Codex hooks, and asks which agent should draw the map. No ArchDraw account is needed to start.',
  },
  {
    n: '02',
    title: 'Let your agent draw the map',
    body: 'Choose Claude Code or Codex to read the repository in read-only mode. The overview lands in one to three minutes; ask for the detailed map when you need it.',
  },
  {
    n: '03',
    title: 'Start your sessions',
    body: 'Claude Code and Codex sessions in the repo appear with their app identity and move to the component they are working on. See approvals and finished turns alongside active work.',
  },
];

const FAQ_JSON_LD = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'SoftwareApplication',
      '@id': 'https://archdraw.hiabhee.online/#application',
      name: 'ArchDraw',
      applicationCategory: 'DeveloperApplication',
      operatingSystem: 'Web',
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
      description: 'A live architecture map for Claude Code and Codex. See where each session is working and which one needs your attention.',
      url: 'https://archdraw.hiabhee.online/',
    },
    {
      '@type': 'FAQPage',
      '@id': 'https://archdraw.hiabhee.online/#faq',
      mainEntity: LIVE_FAQS.map((faq) => ({
        '@type': 'Question',
        name: faq.question,
        acceptedAnswer: { '@type': 'Answer', text: faq.answer },
      })),
    },
  ],
};

export default async function LiveLanding() {
  const heroGraphs = await buildHeroGraphs();
  return (
    <div className={`dark ${styles.landing} ${display.variable} ${body.variable} ${mono.variable}`}>
      <LandingNav />
      <ScrollProgress />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(FAQ_JSON_LD) }} />
      <main>
        {/* ── Hero ─────────────────────────────────────────── */}
        <section id="start" className={styles.hero} aria-labelledby="hero-title">
          <Parallax speed={-90} className={styles.skyLayer}><div className={styles.sky} aria-hidden="true" /></Parallax>
          {/* Static on purpose: the headline is the page's largest paint, so it
              never waits for JavaScript (a CSS rise moves it, never hides it). */}
          <div className={`${styles.shell} ${styles.heroTop} ${styles.heroRise}`}>
            <h1 id="hero-title" className={styles.heroTitle}>
              See which coding agent{' '}
              <em>
                {/* The outcome, drawn as a selected node on the canvas. */}
                <span className={styles.selected}>
                  needs you.
                  <i className={styles.handle} data-at="tl" aria-hidden="true" />
                  <i className={styles.handle} data-at="tr" aria-hidden="true" />
                  <i className={styles.handle} data-at="bl" aria-hidden="true" />
                  <i className={styles.handle} data-at="br" aria-hidden="true" />
                </span>
              </em>
            </h1>
            <p className={styles.heroLead}>
              Watch Claude Code and Codex work on a live map of your app. Spot who’s waiting for approval without checking every tab.
            </p>
            <div className={styles.ctaRow}>
              <CopyCommand size="lg" track="landing_copy_hero" />
            </div>
            <p className={styles.fineprint}>Run in your project folder. Free, no account needed.</p>
            <a
              href="https://www.codehype.ai/product/archdraw?utm_source=codehype_badge"
              target="_blank"
              rel="noopener noreferrer"
            >
              <Image
                src="https://www.codehype.ai/badges/archdraw.svg?variant=find-us&v=20"
                alt="Featured on CodeHype"
                width={180}
                height={65}
                loading="lazy"
                decoding="async"
                unoptimized
                style={{ display: 'inline-block', border: 0, width: '100%', maxWidth: 180, height: 'auto', maxHeight: 65 }}
              />
            </a>
          </div>
          <LandingReveal className={styles.heroStage} amount={0.02} duration={0.4} blur={false} distance={24}>
            <ScrollTilt><LazyLiveMapHero graphs={heroGraphs} /></ScrollTilt>
            <ul className={styles.legend} aria-label="How to read the map">
              <li><span className={styles.liveDot} /> live</li>
              <li>
                <span className="inline-flex gap-1">
                  <LiveAgentMark session={{ agent: 'claude', color: AGENT_SESSION_COLORS.claude }} />
                  <LiveAgentMark session={{ agent: 'codex', color: AGENT_SESSION_COLORS.codex }} />
                </span>
                working
              </li>
              <li><span className={styles.lgHollow} /> heading there</li>
              <li><span className={styles.lgFlag} data-tone="attention" /> needs permission</li>
              <li><span className={styles.lgFlag} /> finished, your turn</li>
              <li><span className={styles.lgPlot} /> new code, not on the map yet</li>
            </ul>
            <ul className={styles.proof} aria-label="Why it is safe to try">
              <li>Free. No account, no credit card.</li>
              <li>Your code and prompts stay on your machine; your selected AI provider may read code to draw the map.</li>
              <li>Read-only: it never changes your code.</li>
              <li>Our source is public on GitHub.</li>
            </ul>
          </LandingReveal>
        </section>

        {/* ── Problem ──────────────────────────────────────── */}
        <section className={styles.problem} aria-labelledby="problem-title">
          <LandingReveal className={`${styles.shell} ${styles.split}`}>
            <div>
              <p className={styles.kicker}>The problem</p>
              <h2 id="problem-title" className={styles.h2}>Six tabs open.<br /><em>Who’s waiting?</em></h2>
            </div>
            <div className={styles.problemBody}>
              <p className={styles.lead}>
                You started six sessions to go faster. Then you spent the afternoon cycling through tabs, looking for the one
                that has been waiting eleven minutes for a yes.
              </p>
              <MorphingTabs
                tabs={[
                  { before: 'claude', after: 'Otter needs you', tone: 'attention' },
                  { before: 'claude', after: 'Fox · your turn', tone: 'done', color: '#ec4899' },
                  { before: 'claude', after: 'Owl' },
                  { before: 'claude', after: 'Lynx' },
                  { before: 'claude', after: 'Heron' },
                  { before: 'claude', after: 'Gecko' },
                ]}
              />
              <p className={styles.note}>Each Claude Code or Codex session gets a marker on the map; Claude sessions also get a name and a terminal title that tells you when they need permission.</p>
            </div>
          </LandingReveal>
        </section>

        {/* ── How it works ─────────────────────────────────── */}
        <section id="how" className={styles.how} aria-labelledby="how-title">
          <div className={styles.shell}>
            <LandingReveal className={styles.sectionHead}>
              <p className={styles.kicker}>How it works</p>
              <h2 id="how-title" className={styles.h2}>From your terminal to <em>a live map.</em></h2>
            </LandingReveal>
            <div className={styles.howGrid}>
              <ScrollSteps steps={STEPS} />
              <PlayOnView className={styles.terminal}>
                <div className={styles.terminalBar} aria-hidden="true"><i /><i /><i /><span>zsh — acme-shop</span></div>
                <pre className={styles.terminalBody} aria-label="Example output of npx -y archdraw-live">
                  {TERMINAL.map((line, i) => (
                    <span key={i} className={styles.tLine} data-kind={line.kind} style={{ animationDelay: `${0.25 + i * 0.32}s` }}>
                      {line.text}
                      {'\n'}
                    </span>
                  ))}
                  <span className={styles.cursor} style={{ animationDelay: `${0.25 + TERMINAL.length * 0.32}s` }} aria-hidden="true" />
                </pre>
              </PlayOnView>
            </div>
          </div>
        </section>

        {/* ── Features ─────────────────────────────────────── */}
        <section id="features" className={styles.features} aria-labelledby="features-title">
          <div className={styles.shell}>
            <LandingReveal className={styles.sectionHead}>
              <p className={styles.kicker}>On the map</p>
              <h2 id="features-title" className={styles.h2}>Everything a glance<br /><em>should tell you.</em></h2>
            </LandingReveal>
            <div className={styles.bento}>
              {FEATURES.map((feature, i) => (
                <LandingReveal key={feature.title} delay={(i % 3) * 0.06} className={feature.wide ? styles.cellWide : styles.cell}>
                  <article className={styles.card}>
                    <div className={styles.art}>{feature.art}</div>
                    <h3>{feature.title}</h3>
                    <p>{feature.body}</p>
                  </article>
                </LandingReveal>
              ))}
            </div>
          </div>
        </section>

        {/* ── Privacy ──────────────────────────────────────── */}
        <section id="privacy" className={styles.privacy} aria-labelledby="privacy-title">
          <LandingReveal className={styles.shell}>
            <div className={styles.sectionHead}>
              <p className={styles.kicker}>What leaves your machine</p>
              <h2 id="privacy-title" className={styles.h2}>Paths, <em>never code.</em></h2>
            </div>
            <div className={styles.ledger}>
              <div className={styles.ledgerCol}>
                <h3><span className={styles.ledgerMark} data-tone="sent" /> Sent to ArchDraw</h3>
                <ul>
                  <li>Component names and the folders they own</li>
                  <li>Which files each session reads or edits</li>
                  <li>What it is doing: reading, running a command, writing, waiting, done</li>
                  <li>The step it is on, from the agent’s own to-do list</li>
                </ul>
              </div>
              <div className={styles.ledgerCol}>
                <h3><span className={styles.ledgerMark} data-tone="kept" /> Stays on your machine</h3>
                <ul>
                  <li>File contents and diffs</li>
                  <li>The commands it runs and their output</li>
                  <li>Your prompts, matched to the map locally</li>
                  <li>Your agent token, kept in <code>~/.archdraw</code>, outside the repo and out of Claude’s context</li>
                </ul>
              </div>
              <div className={styles.ledgerProof}>
                <p>Don’t take our word for it.</p>
                <code className={styles.inlineCmd}><span>$</span> cat ~/.archdraw/hooks/archdraw-project.mjs</code>
                <p className={styles.ledgerSmall}>the hook that reports to ArchDraw is one plain file you can read.</p>
                <code className={styles.inlineCmd}><span>$</span> npx -y archdraw-live stop</code>
                <p className={styles.ledgerSmall}>disconnects the repo.</p>
              </div>
            </div>
          </LandingReveal>
        </section>

        {/* ── Learn: system design tutorials + architecture diagram templates ── */}
        <section id="learn" className={styles.learn} aria-labelledby="learn-title">
          <div className={styles.shell}>
            <div className={styles.sectionHead}>
              <p className={styles.kicker}>Learn</p>
              <h2 id="learn-title" className={styles.h2}>System design, <em>drawn out.</em></h2>
            </div>
            <div className={styles.learnGrid}>
              <nav aria-labelledby="learn-tutorials-title" className={styles.learnCol}>
                <h3 id="learn-tutorials-title" className={styles.learnTitle}>
                  <Link href="/tutorials">System design tutorials</Link>
                </h3>
                <p className={styles.note}>Design a real system step by step, with every component and trade-off explained.</p>
                <ul className={styles.learnList}>
                  {HOME_TUTORIALS.map((t) => (
                    <li key={t.id}><Link href={`/tutorials/${t.id}`}>{tutorialHeading(t)}</Link></li>
                  ))}
                </ul>
                <Link href="/tutorials" className={styles.learnMore}>All {TUTORIALS.length} system design tutorials →</Link>
              </nav>
              <nav aria-labelledby="learn-templates-title" className={styles.learnCol}>
                <h3 id="learn-templates-title" className={styles.learnTitle}>
                  <Link href="/templates">Architecture diagram templates</Link>
                </h3>
                <p className={styles.note}>Free, editable architecture diagrams of real products and common patterns.</p>
                <ul className={styles.learnList}>
                  {HOME_TEMPLATES.map((t) => (
                    <li key={t.id}><Link href={`/templates/${templateSlug(t)}`}>{templateHeading(t)}</Link></li>
                  ))}
                </ul>
                <Link href="/templates" className={styles.learnMore}>All {TEMPLATES.length} architecture diagram templates →</Link>
              </nav>
            </div>
          </div>
        </section>

        {/* ── FAQ ──────────────────────────────────────────── */}
        <section id="faq" className={styles.faq} aria-labelledby="faq-title">
          <LandingReveal className={`${styles.shell} ${styles.split}`}>
            <div>
              <p className={styles.kicker}>Questions</p>
              <h2 id="faq-title" className={styles.h2}>Good to know.</h2>
              <p className={styles.faqAside}>
                Need a diagram rather than a live map?{' '}
                <Link href="/editor" data-track="landing_open_editor">Describe a system</Link>,{' '}
                <Link href="/repo-diagram">map a public repo</Link> or{' '}
                <Link href="/mcp">draw from your agent</Link>.
              </p>
            </div>
            <div className={styles.faqList}>
              {LIVE_FAQS.map((faq) => (
                <details key={faq.question} className={styles.faqItem}>
                  <summary>{faq.question}</summary>
                  <p>{faq.answer}</p>
                </details>
              ))}
            </div>
          </LandingReveal>
        </section>

        {/* ── Final call ───────────────────────────────────── */}
        <section className={styles.final} aria-labelledby="final-title">
          <Parallax speed={-70} className={styles.skyLayer}><div className={styles.sky} aria-hidden="true" /></Parallax>
          <div className={`${styles.shell} ${styles.finalInner}`}>
            <h2 id="final-title" className={styles.finalTitle}><WordRise text="Open the map." /><br /><WordRise text="" italic="Then start the agents." /></h2>
            <CopyCommand size="lg" track="landing_copy_final" />
            <p className={styles.fineprint}>
              Free. No account to start. Requires Node 18 or later and either Claude Code or Codex.
            </p>
          </div>
        </section>
      </main>
      <Footer />
      <LandingBootstrap />
    </div>
  );
}
