import { MapPinOff } from 'lucide-react';
import { venues as copy } from '@content/site';
import { ButtonLink } from '@ui/Button';
import { Container } from '@ui/Section';

/** An unknown, unpublished or hidden Partner page. */
export default function VenueNotFound() {
  return (
    <Container className="flex flex-col items-center py-24 text-center sm:py-32">
      <span className="flex h-14 w-14 items-center justify-center rounded-full bg-surface-2">
        <MapPinOff className="h-6 w-6 text-ink-muted" aria-hidden="true" />
      </span>
      <h1 className="mt-6 text-[2rem] font-extrabold leading-tight sm:text-[2.5rem]">{copy.notFound.title}</h1>
      <p className="mt-3 max-w-xl leading-relaxed text-ink-muted">{copy.notFound.body}</p>
      <div className="mt-8 flex flex-wrap justify-center gap-3">
        <ButtonLink href="/venues">{copy.notFound.cta}</ButtonLink>
        <ButtonLink href="/" variant="secondary">
          Back to home
        </ButtonLink>
      </div>
    </Container>
  );
}
