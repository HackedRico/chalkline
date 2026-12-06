export function Wordmark({ href }: { href?: string }) {
  const mark = (
    <>
      <span className="wordmark-tape" aria-hidden="true" />
      Chalkline
    </>
  )
  return href === undefined ? (
    <span className="wordmark">{mark}</span>
  ) : (
    <a className="wordmark tap-target" href={href}>
      {mark}
    </a>
  )
}
