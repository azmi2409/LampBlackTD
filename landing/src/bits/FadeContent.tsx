// React Bits FadeContent (c83b5e7e02), adapted for static HTML and reduced motion.
import { useEffect, useRef, type ReactNode } from 'react';

export default function FadeContent({ children, className }: { children: ReactNode; className: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = ref.current!;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches || element.getBoundingClientRect().top < innerHeight) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
        element.animate([{ opacity: 0.3, transform: 'translateY(16px)' }, { opacity: 1, transform: 'none' }],
          { duration: 420, easing: 'ease-out' });
      }
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return <div ref={ref} className={className}>{children}</div>;
}
