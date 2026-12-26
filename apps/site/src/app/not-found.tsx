import Link from 'next/link';

export default function NotFound() {
  return (
    <section className="container prose">
      <h1>Page not found</h1>
      <p>
        That page doesn&apos;t exist. Try the <Link href="/">home page</Link> or{' '}
        <Link href="/support">support</Link>.
      </p>
    </section>
  );
}
