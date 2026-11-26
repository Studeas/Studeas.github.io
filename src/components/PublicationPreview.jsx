import { useEffect, useRef, useState } from 'react';

function AnimatedPreview({ publication }) {
  const container = useRef(null);
  const video = useRef(null);
  const [nearViewport, setNearViewport] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const { preview, title, image } = publication;

  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => {
      setNearViewport(entry.isIntersecting);
      if (entry.isIntersecting) setLoaded(true);
    }, { rootMargin: '100px' });
    observer.observe(container.current);
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const updatePreference = (event) => setReducedMotion(event.matches);
    preference.addEventListener('change', updatePreference);
    return () => {
      observer.disconnect();
      preference.removeEventListener('change', updatePreference);
    };
  }, []);

  useEffect(() => {
    const syncPlayback = () => {
      const element = video.current;
      if (!element) return;
      if (loaded && nearViewport && !reducedMotion && !document.hidden) {
        element.play().catch(() => { /* Autoplay restrictions leave the poster visible. */ });
      } else {
        element.pause();
      }
    };
    syncPlayback();
    document.addEventListener('visibilitychange', syncPlayback);
    return () => document.removeEventListener('visibilitychange', syncPlayback);
  }, [loaded, nearViewport, reducedMotion]);

  return (
    <div ref={container} className="h-full w-full">
      {failed ? (
        <img src={image} alt={title} className="h-full w-full object-cover" />
      ) : (
        <video
          ref={video}
          src={loaded && !reducedMotion ? preview.src : undefined}
          poster={preview.poster}
          aria-label={preview.label}
          autoPlay={!reducedMotion && nearViewport}
          muted loop playsInline preload="metadata"
          controls={false} disablePictureInPicture disableRemotePlayback
          width="640" height="400"
          onError={() => setFailed(true)}
          className="pointer-events-none h-full w-full object-cover"
        />
      )}
    </div>
  );
}

export default function PublicationPreview({ publication }) {
  return (
    <div className="aspect-[16/10] w-full overflow-hidden rounded-xl bg-stone-100 shadow-sm dark:bg-stone-800">
      {publication.preview ? <AnimatedPreview publication={publication} /> : (
        <img src={publication.thumbnail || publication.image} alt={publication.title} className="h-full w-full object-cover" />
      )}
    </div>
  );
}
