/**
 * The two photographs on the landing page.
 *
 * Real students, not illustrations: someone being shown this app should see
 * who it is for before they read a word, and the people in it should look
 * like the people who will use it. The study photo is Nigerian secondary
 * students in uniform — the JAMB and WAEC demographic this is built for.
 *
 * Both are Pexels, whose licence allows commercial use with no attribution
 * required. Credited in the README anyway, because the photographer did the
 * work.
 *
 * Cost control, because the app promises to work on little data:
 *   - served at 1200x750 and ~120 KB each, not full resolution
 *   - `loading="lazy"` so the coding photo below the fold costs nothing until
 *     it is scrolled to
 *   - explicit width/height so the card does not jump when they land
 *   - they appear ONLY on the landing page, never on a study screen
 */

interface PhotoProps {
  /** Eager for the first photo above the fold; lazy for the rest. */
  priority?: boolean;
}

function Photo({
  src,
  alt,
  priority = false,
}: PhotoProps & { src: string; alt: string }) {
  return (
    <img
      src={src}
      alt={alt}
      width={1200}
      height={750}
      loading={priority ? "eager" : "lazy"}
      decoding="async"
      // Fixed aspect ratio with object-cover: the card keeps its shape at
      // every width, and the photo crops rather than letterboxing.
      className="aspect-[8/5] w-full object-cover"
    />
  );
}

export function BooksArt({ priority }: PhotoProps = {}) {
  return (
    <Photo
      src="/images/studying.jpg"
      alt="Secondary school students in uniform sitting together in a lecture hall"
      {...(priority ? { priority } : {})}
    />
  );
}

export function CodeArt({ priority }: PhotoProps = {}) {
  return (
    <Photo
      src="/images/coding.jpg"
      alt="A developer leaning over a keyboard, writing code on a monitor"
      {...(priority ? { priority } : {})}
    />
  );
}
