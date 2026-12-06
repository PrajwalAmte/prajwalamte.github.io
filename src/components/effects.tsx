import { useEffect, useRef, useState } from 'react';
import type { PointerEvent, ReactNode } from 'react';
import { motion, useReducedMotion, useScroll, useSpring } from 'framer-motion';

const GLYPHS = '01<>/\\{}[]=+*#_';

const randomGlyph = () => GLYPHS[Math.floor(Math.random() * GLYPHS.length)];

/**
 * Resolves text from random glyphs, left to right, the first time it scrolls
 * into view. Screen readers get the final text; the scramble is aria-hidden.
 */
export const DecodeText = ({ text, duration = 700 }: { text: string; duration?: number }) => {
  const reduceMotion = useReducedMotion();
  const ref = useRef<HTMLSpanElement>(null);
  const [display, setDisplay] = useState(text);

  useEffect(() => {
    const node = ref.current;
    if (reduceMotion || !node) {
      setDisplay(text);
      return undefined;
    }

    let frame = 0;
    const run = () => {
      const start = performance.now();
      const tick = (now: number) => {
        const progress = Math.min((now - start) / duration, 1);
        const settled = Math.floor(progress * text.length);
        setDisplay(
          text
            .split('')
            .map((char, i) => (i < settled || char === ' ' ? char : randomGlyph()))
            .join(''),
        );
        if (progress < 1) {
          frame = requestAnimationFrame(tick);
        }
      };
      frame = requestAnimationFrame(tick);
    };

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          observer.disconnect();
          run();
        }
      },
      { threshold: 0.6 },
    );
    observer.observe(node);

    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [text, duration, reduceMotion]);

  return (
    <span ref={ref}>
      <span className="sr-only">{text}</span>
      <span aria-hidden="true">{display}</span>
    </span>
  );
};

/** Types text once, then leaves a blinking block caret after it. */
export const TypedLine = ({ text, delay = 900 }: { text: string; delay?: number }) => {
  const reduceMotion = useReducedMotion();
  const [count, setCount] = useState(reduceMotion ? text.length : 0);

  useEffect(() => {
    if (reduceMotion) {
      setCount(text.length);
      return undefined;
    }
    setCount(0);
    let interval = 0;
    const timeout = window.setTimeout(() => {
      interval = window.setInterval(() => {
        setCount((current) => {
          if (current >= text.length) {
            window.clearInterval(interval);
            return current;
          }
          return current + 1;
        });
      }, 70);
    }, delay);
    return () => {
      window.clearTimeout(timeout);
      window.clearInterval(interval);
    };
  }, [text, delay, reduceMotion]);

  return (
    <span className="font-mono">
      <span className="text-accent" aria-hidden="true">
        &gt;{' '}
      </span>
      <span className="sr-only">{text}</span>
      <span aria-hidden="true">{text.slice(0, count)}</span>
      <span className="caret" aria-hidden="true" />
    </span>
  );
};

/** Thin accent bar under the nav that tracks page scroll. */
export const ScrollProgress = () => {
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, { stiffness: 200, damping: 40, restDelta: 0.001 });
  return (
    <motion.div
      aria-hidden="true"
      className="absolute left-0 right-0 bottom-0 h-0.5 bg-accent origin-left"
      style={{ scaleX }}
    />
  );
};

/**
 * Dot grid behind the hero, faded at the edges, with a soft accent glow that
 * follows the pointer. The glow moves by transform only.
 */
export const HeroBackdrop = () => {
  const reduceMotion = useReducedMotion();
  const glowRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (reduceMotion || !window.matchMedia('(pointer: fine)').matches) {
      return undefined;
    }
    const glow = glowRef.current;
    const host = glow?.parentElement;
    if (!glow || !host) {
      return undefined;
    }
    let frame = 0;
    const onMove = (event: globalThis.PointerEvent) => {
      const rect = host.getBoundingClientRect();
      const x = event.clientX - rect.left - 240;
      const y = event.clientY - rect.top - 240;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        glow.style.transform = `translate3d(${x}px, ${y}px, 0)`;
        glow.style.opacity = '1';
      });
    };
    const onLeave = () => {
      glow.style.opacity = '0';
    };
    const header = host.parentElement ?? host;
    header.addEventListener('pointermove', onMove);
    header.addEventListener('pointerleave', onLeave);
    return () => {
      cancelAnimationFrame(frame);
      header.removeEventListener('pointermove', onMove);
      header.removeEventListener('pointerleave', onLeave);
    };
  }, [reduceMotion]);

  return (
    <div aria-hidden="true" className="hero-backdrop absolute inset-0 -z-10 overflow-hidden pointer-events-none">
      <div ref={glowRef} className="hero-glow" />
    </div>
  );
};

/** Card wrapper whose border and fill light up around the pointer. */
export const SpotlightCard = ({ className = '', children }: { className?: string; children: ReactNode }) => {
  const ref = useRef<HTMLDivElement>(null);
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const node = ref.current;
    if (!node) {
      return;
    }
    const rect = node.getBoundingClientRect();
    node.style.setProperty('--mx', `${event.clientX - rect.left}px`);
    node.style.setProperty('--my', `${event.clientY - rect.top}px`);
  };
  return (
    <div ref={ref} onPointerMove={onPointerMove} className={`spotlight-card ${className}`}>
      {children}
    </div>
  );
};
