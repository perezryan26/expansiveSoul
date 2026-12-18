/** @jsxImportSource preact */
import type { InputHTMLAttributes, TextareaHTMLAttributes } from 'preact';

type Props = {
  name: string;
  label: string;
  error?: string;
  onEdit: (name: string) => void;
} & (
  | ({ multiline?: false } & InputHTMLAttributes<HTMLInputElement>)
  | ({ multiline: true } & TextareaHTMLAttributes<HTMLTextAreaElement>)
);

/** Label + input + inline error, wired for screen readers. */
export default function Field({ name, label, error, onEdit, multiline, ...rest }: Props) {
  const id = `f-${name}`;
  const a11y = {
    id,
    name,
    class: 'input',
    'aria-invalid': error ? true : undefined,
    'aria-describedby': error ? `${id}-err` : undefined,
    onInput: () => onEdit(name),
  };
  return (
    <div class="field">
      <label for={id}>{label}</label>
      {multiline ? (
        <textarea {...a11y} {...(rest as TextareaHTMLAttributes<HTMLTextAreaElement>)} />
      ) : (
        <input {...a11y} {...(rest as InputHTMLAttributes<HTMLInputElement>)} />
      )}
      {error && (
        <p id={`${id}-err`} class="field-error">
          {error}
        </p>
      )}
    </div>
  );
}
