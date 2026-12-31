import { motion, useReducedMotion } from 'framer-motion';

// Adapted from ryzenovod/moscow-editorial-folio components/Frame.tsx (MIT).
export function EditorialFrame({ image, alt }: { image: string; alt: string }) {
  const reducedMotion = useReducedMotion();
  return (
    <motion.div
      initial={reducedMotion ? false : { opacity: 0.8, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: reducedMotion ? 0 : 0.35, ease: [0.16, 1, 0.3, 1] }}
      className="relative min-w-0 overflow-hidden rounded-sm aspect-[3/2] bg-zinc-900"
    >
      <img src={image} alt={alt} width={1200} height={800} className="absolute inset-0 size-full object-cover" />
    </motion.div>
  );
}
