import ClickSpark from './bits/ClickSpark';

export default function Play() {
  return <ClickSpark className="ignite" style={{ width: 'fit-content', height: 'auto' }}
    sparkColor={['#ffc067', '#ff8570', '#fff0c5']} sparkRadius={66} sparkCount={15}
    shape="streak" sparkWidth={3} randomness={0.7} duration={370}>
    <a className="play" href="https://play.lampblack.web.id/">
      <svg viewBox="0 0 20 22" width="18" height="20" aria-hidden="true"><path fill="currentColor" d="M1 2Q1 0 3 1L19 10Q20 11 19 12L3 21Q1 22 1 20Z"/></svg>
      Play now
    </a>
  </ClickSpark>;
}
