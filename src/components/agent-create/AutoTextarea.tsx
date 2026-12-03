import { useEffect, useRef } from 'react';

/**
 * A textarea that grows to its content, so a paragraph is never read through a
 * slot. The brief is the one field on the review screen that runs to several
 * lines, and a fixed-height box turns it into a peephole.
 */
const AutoTextarea = ({
  value,
  onChange,
  ...rest
}: React.TextareaHTMLAttributes<HTMLTextAreaElement> & {
  value: string;
  onChange: (e: React.ChangeEvent<HTMLTextAreaElement>) => void;
}) => {
  const ref = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [value]);

  return (
    <textarea
      ref={ref}
      value={value}
      onChange={onChange}
      rows={1}
      className="w-full resize-none overflow-hidden bg-transparent text-sm leading-relaxed text-muted-foreground outline-none"
      {...rest}
    />
  );
};

export default AutoTextarea;
