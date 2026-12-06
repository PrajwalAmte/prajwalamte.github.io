import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { useReducedMotion } from 'framer-motion';
import portfolioData from '../data/portfolio.json';
import { blogPosts } from '../data/blogPosts';
import type { ExperienceEntry, Project, SkillCategory } from '../types/portfolio';

const allProjects = portfolioData.projects as Project[];
// Not deployed yet, so the agent does not point visitors at them.
const AGENT_HIDDEN = ['Evidelta', 'Lumen'];
const projects = allProjects.filter((project) => !AGENT_HIDDEN.some((name) => project.title.startsWith(name)));
// What the agent leads with when asked what he has built.
const HIGHLIGHTS = ['Calibrate', 'Finora', 'Minerva', 'AI Engineering Patterns', 'LearnTrade'];

// One-line summaries the agent uses when it lists the highlights.
const TAGLINES: Record<string, string> = {
  Calibrate: 'a Rust tool that finds wasted GPU compute in training jobs',
  Finora: 'an encrypted, local-first finance app for Android and iOS',
  Minerva: 'a C++20 chess engine with NNUE evaluation',
  'AI Engineering Patterns': '37 patterns for production LLM systems',
  LearnTrade: 'local-first stock research with backtested signals',
};

const getHighlights = () =>
  HIGHLIGHTS.map((name) => projects.find((p) => p.title.startsWith(name))).filter(
    (p): p is Project => Boolean(p),
  );
const experience = portfolioData.experience as ExperienceEntry[];
const skills = portfolioData.skills as SkillCategory[];
const { personal } = portfolioData;

type TraceKind = 'plan' | 'tool' | 'result';

interface TraceLine {
  kind: TraceKind;
  text: string;
}

interface AgentLink {
  label: string;
  href: string;
  external?: boolean;
}

interface AgentRun {
  trace: TraceLine[];
  answer: string;
  links: AgentLink[];
}

const SUGGESTIONS = [
  'What has he built?',
  'What does he build with agentic AI?',
  'Show me systems work',
  'What is he doing at Fidelity?',
  'Does he write?',
  'How do I reach him?',
];

const DEMO_QUERY = SUGGESTIONS[0];

const shortName = (title: string) => title.split(' - ')[0];

const firstSentence = (text: string) => {
  const match = text.match(/^.*?[.!?](\s|$)/);
  return (match ? match[0] : text).trim();
};

const projectLinks = (list: Project[]): AgentLink[] =>
  list.map((project) => ({
    label: shortName(project.title),
    href: project.website ?? project.github ?? '#projects',
    external: Boolean(project.website ?? project.github),
  }));

/** Times a lookup so the trace reports what the call actually cost. */
const timed = <T,>(fn: () => T): [T, string] => {
  const start = performance.now();
  const value = fn();
  const ms = performance.now() - start;
  const us = Math.round(ms * 1000);
  return [value, ms >= 1 ? `${ms.toFixed(1)}ms` : us < 1 ? 'under 1µs' : `${us}µs`];
};

const searchProjects = (tags: string[]) =>
  projects.filter((project) =>
    project.tech.some((tech) => tags.some((tag) => tech.toLowerCase().includes(tag.toLowerCase()))),
  );

const intents: { id: string; match: RegExp; run: () => Omit<AgentRun, 'trace'> & { trace: TraceLine[] } }[] = [
  {
    id: 'projects.ai',
    match: /\bai\b|agent|llm|rag|gpt|machine learning|\bml\b|genai/,
    run: () => {
      const [picks, cost] = timed(getHighlights);
      const work = experience[0].roles[0];
      return {
        trace: [
          { kind: 'tool', text: 'read("experience/fidelity/current")' },
          { kind: 'result', text: `"${work.role}", ${work.points.length} points` },
          { kind: 'tool', text: `get_projects([${HIGHLIGHTS.map((h) => `"${h}"`).join(', ')}])` },
          { kind: 'result', text: `${picks.length} projects in ${cost}` },
        ],
        answer: `At ${experience[0].company} he works on agentic AI use cases for risk and compliance. On the side he has built ${picks
          .map((p) => shortName(p.title))
          .join(', ')}.`,
        links: projectLinks(picks),
      };
    },
  },
  {
    id: 'projects.systems',
    match: /system|rust|c\+\+|gpu|cuda|perf|chess|engine|low.?level|infra|terraform|cloud/,
    run: () => {
      const tags = ['C++', 'Rust', 'CUDA', 'Terraform'];
      const [hits, cost] = timed(() => searchProjects(tags));
      return {
        trace: [
          { kind: 'tool', text: `search_projects(tags=[${tags.map((t) => `"${t}"`).join(', ')}])` },
          { kind: 'result', text: `${hits.length} matches in ${cost}` },
        ],
        answer: hits.map((p) => `${shortName(p.title)}: ${firstSentence(p.description)}`).join(' '),
        links: projectLinks(hits.slice(0, 3)),
      };
    },
  },
  {
    id: 'experience',
    match: /work|job|fidelity|experience|role|company|career|intern/,
    run: () => {
      const [entry, cost] = timed(() => experience[0]);
      const [current] = entry.roles;
      return {
        trace: [
          { kind: 'tool', text: 'read("experience")' },
          { kind: 'result', text: `${entry.roles.length} roles at ${entry.company} in ${cost}` },
        ],
        answer: `${current.role} at ${entry.company} since ${current.duration.split(' - ')[0]}. ${current.points
          .slice(0, 2)
          .join(' ')}`,
        links: [{ label: 'Experience', href: '#experience' }],
      };
    },
  },
  {
    id: 'blog',
    match: /blog|writ|article|post|read|medium/,
    run: () => {
      const [posts, cost] = timed(() => blogPosts.slice(0, 3));
      return {
        trace: [
          { kind: 'tool', text: 'list_posts(limit=3, sort="newest")' },
          { kind: 'result', text: `${posts.length} posts in ${cost}` },
        ],
        answer: `Yes. Latest: ${posts.map((post) => `“${post.title}”`).join(', ')}.`,
        links: posts.map((post) => ({ label: post.title, href: `/blog/${post.slug}` })),
      };
    },
  },
  {
    id: 'skills',
    match: /skill|stack|tech|language|tool|know/,
    run: () => {
      const [categories, cost] = timed(() => skills.map((s) => s.category));
      return {
        trace: [
          { kind: 'tool', text: 'read("skills")' },
          { kind: 'result', text: `${categories.length} groups in ${cost}` },
        ],
        answer: `${categories.join(', ')}. Languages: ${skills[0].groups[0].items.join(', ')}.`,
        links: [{ label: 'Skills', href: '#skills' }],
      };
    },
  },
  {
    id: 'contact',
    match: /contact|email|reach|hire|linkedin|talk|connect|resume|cv/,
    run: () => ({
      trace: [
        { kind: 'tool', text: 'read("personal.contact")' },
        { kind: 'result', text: '3 channels' },
      ],
      answer: `Email is fastest: ${personal.email}. He is also on GitHub and LinkedIn, and his resume is one click away.`,
      links: [
        { label: 'Email', href: `mailto:${personal.email}` },
        { label: 'LinkedIn', href: personal.linkedin, external: true },
        { label: 'Resume', href: personal.resumePath },
      ],
    }),
  },
  {
    id: 'projects.all',
    match: /project|built|build|made|portfolio|side|highlight|best/,
    run: () => {
      const [picks, cost] = timed(getHighlights);
      return {
        trace: [
          { kind: 'tool', text: 'get_projects(highlights)' },
          { kind: 'result', text: `${picks.length} of ${projects.length} in ${cost}` },
        ],
        answer: picks.map((p) => `${shortName(p.title)}, ${TAGLINES[shortName(p.title)]}.`).join(' '),
        links: projectLinks(picks),
      };
    },
  },
];

const answer = (query: string): AgentRun => {
  const q = query.toLowerCase();
  const named = projects.find((p) => q.includes(shortName(p.title).toLowerCase()));
  if (named) {
    return {
      trace: [
        { kind: 'plan', text: `intent: project.lookup("${shortName(named.title)}")` },
        { kind: 'tool', text: `get_project("${shortName(named.title)}")` },
        { kind: 'result', text: `${named.tech.length} technologies, ${named.website ? 'live' : 'source only'}` },
      ],
      answer: `${named.description} Built with ${named.tech.join(', ')}.`,
      links: projectLinks([named]),
    };
  }
  if (/sudo/.test(q)) {
    return {
      trace: [
        { kind: 'plan', text: 'intent: privilege.escalation' },
        { kind: 'result', text: 'permission granted: hire mode' },
      ],
      answer: `Nice. The fastest path is an email to ${personal.email}.`,
      links: [{ label: 'Email', href: `mailto:${personal.email}` }],
    };
  }
  const intent = intents.find((i) => i.match.test(q));
  if (!intent) {
    return {
      trace: [
        { kind: 'plan', text: 'intent: unknown' },
        { kind: 'result', text: 'no grounded answer on this page' },
      ],
      answer: 'I only answer from what is on this site, and I could not match that. Try projects, AI, systems, work, writing or contact.',
      links: [],
    };
  }
  const run = intent.run();
  return { ...run, trace: [{ kind: 'plan', text: `intent: ${intent.id}` }, ...run.trace] };
};

const STEP_MS = 420;

const AgentConsole = () => {
  const reduceMotion = useReducedMotion();
  const [query, setQuery] = useState('');
  const [trace, setTrace] = useState<TraceLine[]>([]);
  const [result, setResult] = useState<AgentRun | null>(null);
  const [busy, setBusy] = useState(false);
  const [touched, setTouched] = useState(false);
  const timers = useRef<number[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);

  const clearTimers = () => {
    timers.current.forEach((id) => window.clearTimeout(id));
    timers.current = [];
  };

  const later = (fn: () => void, ms: number) => {
    timers.current.push(window.setTimeout(fn, ms));
  };

  const ask = (text: string) => {
    const question = text.trim();
    if (!question) {
      return;
    }
    clearTimers();
    const run = answer(question);
    setQuery(question);
    setResult(null);
    if (reduceMotion) {
      setTrace(run.trace);
      setResult(run);
      return;
    }
    setBusy(true);
    setTrace([]);
    run.trace.forEach((line, i) => later(() => setTrace((current) => [...current, line]), STEP_MS * (i + 1)));
    later(() => {
      setResult(run);
      setBusy(false);
    }, STEP_MS * (run.trace.length + 1));
  };

  // A first run plays by itself, so a visitor sees the agent work before touching it.
  useEffect(() => {
    if (touched) {
      return undefined;
    }
    if (reduceMotion) {
      ask(DEMO_QUERY);
      return undefined;
    }
    let typed = 0;
    later(function type() {
      typed += 1;
      setQuery(DEMO_QUERY.slice(0, typed));
      if (typed < DEMO_QUERY.length) {
        later(type, 38);
      } else {
        later(() => ask(DEMO_QUERY), 300);
      }
    }, 1400);
    return clearTimers;
    // The demo runs once on mount; later runs come from the visitor.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (event.key === '/' && !/input|textarea/i.test(target.tagName)) {
        event.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => clearTimers, []);

  const takeOver = () => {
    if (!touched) {
      setTouched(true);
      clearTimers();
      setBusy(false);
    }
  };

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    takeOver();
    ask(query);
  };

  return (
    <section
      aria-label="Ask about Prajwal"
      className="agent-console w-full rounded-xl border border-rule bg-surface font-mono text-sm"
    >
      <div className="flex items-center justify-between gap-4 px-4 py-3 border-b border-rule">
        <span className="text-muted">agent://prajwal</span>
        <span className={busy ? 'text-accent' : 'text-faint'}>{busy ? 'running' : 'ready'}</span>
      </div>

      <form onSubmit={onSubmit} className="flex items-center gap-2 px-4 py-3 border-b border-rule">
        <span className="text-accent" aria-hidden="true">&gt;</span>
        <label htmlFor="agent-query" className="sr-only">
          Ask a question about Prajwal
        </label>
        <input
          id="agent-query"
          ref={inputRef}
          value={query}
          onChange={(event) => {
            takeOver();
            setQuery(event.target.value);
          }}
          onFocus={takeOver}
          placeholder="ask anything, or press /"
          autoComplete="off"
          spellCheck={false}
          className="flex-1 min-w-0 bg-transparent text-ink placeholder:text-faint outline-none"
        />
        <button
          type="submit"
          className="px-2 py-1 rounded text-xs border border-rule-strong hover:border-accent hover:text-accent transition-colors"
        >
          run
        </button>
      </form>

      <div className="px-4 py-4 min-h-[15rem]">
        <ol className="space-y-1.5" aria-label="Agent trace">
          {trace.map((line, i) => (
            <li key={`${line.text}-${i}`} className="agent-line flex gap-3">
              <span className={`w-12 flex-shrink-0 ${line.kind === 'tool' ? 'text-accent' : 'text-faint'}`}>
                {line.kind}
              </span>
              <span className={`min-w-0 break-words ${line.kind === 'result' ? 'text-muted' : 'text-body'}`}>
                {line.text}
              </span>
            </li>
          ))}
          {busy && (
            <li className="flex gap-3" aria-hidden="true">
              <span className="w-12 flex-shrink-0 text-faint">...</span>
              <span className="caret" />
            </li>
          )}
        </ol>

        <div aria-live="polite">
          {result && (
            <div className="agent-line mt-4 pt-4 border-t border-rule">
              <p className="font-sans text-base text-ink leading-relaxed">{result.answer}</p>
              {result.links.length > 0 && (
                <ul className="flex flex-wrap gap-2 mt-4">
                  {result.links.map((link) => (
                    <li key={link.href}>
                      <a
                        href={link.href}
                        {...(link.external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
                        className="inline-block px-2.5 py-1 rounded border border-rule-strong hover:border-accent hover:text-accent transition-colors"
                      >
                        {link.label}
                      </a>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      </div>

      <div className="px-4 py-3 border-t border-rule">
        <ul className="flex flex-wrap gap-2" aria-label="Suggested questions">
          {SUGGESTIONS.slice(1).map((suggestion) => (
            <li key={suggestion}>
              <button
                type="button"
                onClick={() => {
                  takeOver();
                  ask(suggestion);
                }}
                className="px-2.5 py-1 rounded-full text-xs bg-chip text-chip-ink hover:text-accent transition-colors"
              >
                {suggestion}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
};

export default AgentConsole;
