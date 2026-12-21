// The version log the app shows, newest first. Short, player-facing, plain text.
export const VERSIONS = [
  { v: 'v0.1.1', date: '2026-12-21', notes: [
    'Works on networks that block direct connections: Psst switches to a relay by itself when it needs to.',
  ] },
  { v: 'v0.1.0', date: '2026-12-20', notes: [
    'Audience: join with a room code or QR code, then send a ping or a message with a topic, slide number, photo and name, marked urgent or not.',
    'Presenter: a password-protected inbox with urgent alerts, a join screen to project, and a list by slide for fixing things afterwards.',
    'Open the presenter view on more than one device with the same code and password; they stay in step.',
  ] },
]
