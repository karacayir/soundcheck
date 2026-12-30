import { Navigate, type To } from 'react-router-dom'

/** For the page at the top, which would go back there for any other new address (see `FromTheTop`). */
export const STAYS = { stays: true }

/**
 * The same page has another address: a band has moved, or a link is from before
 * there were numbers. Whoever is reading it stays where they are.
 */
export const Onward = ({ to }: { to: To }) => <Navigate to={to} replace state={STAYS} />
