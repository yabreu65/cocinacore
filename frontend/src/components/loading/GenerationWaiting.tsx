'use client';

import { useEffect, useRef } from 'react';
import styles from './GenerationWaiting.module.css';

type Props = {
  title: string;
  description: string;
  labels: readonly string[];
};

export default function GenerationWaiting({ title, description, labels }: Props) {
  const region = useRef<HTMLElement>(null);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      const node = region.current;
      if (!node) return;
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      node.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'center' });
    });
    return () => window.cancelAnimationFrame(frame);
  }, []);

  return (
    <div className={styles.anchor}>
    <section ref={region} role="status" aria-live="polite" className={styles.status}>
      <span className={styles.spinner} aria-hidden="true" />
      <div className={styles.content}>
        <h2 className={styles.title}>{title}</h2>
        <p className={styles.description}>{description}</p>
        <p className={styles.hint}>Esto puede tardar unos momentos. No necesitas volver a pulsar.</p>
        <div className={styles.skeleton} aria-hidden="true">
          {labels.map((label) => (
            <div className={styles.row} key={label}>
              <span className={styles.label}>{label}</span>
              <span className={styles.bar} />
            </div>
          ))}
        </div>
      </div>
    </section>
    </div>
  );
}
