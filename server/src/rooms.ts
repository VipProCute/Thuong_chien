import { createHash, randomInt } from 'node:crypto'
import { RoomResponseSchema } from '@tc/contracts'
import type { DatabaseSync } from 'node:sqlite'
import { isConnected } from './pvp-barrier.ts'

const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
export const inviteCode = () => Array.from({ length: 8 }, () => alphabet[randomInt(alphabet.length)]).join('')
export const inviteHash = (code: string) => createHash('sha256').update(code).digest('hex')

export function roomView(db: DatabaseSync, id: string, owner: string, now: number) {
  const room = db.prepare('SELECT * FROM rooms WHERE match_id=?').get(id) as any
  const seats = db.prepare('SELECT * FROM room_seats WHERE match_id=? ORDER BY rowid').all(id) as any[]
  if (!room || !seats.some(seat => seat.owner_id === owner)) return undefined
  const match = db.prepare('SELECT phase, round FROM matches WHERE id=?').get(id) as { phase: string; round: number } | undefined
  return RoomResponseSchema.parse({ room: {
    matchId: id, status: room.status, isHost: room.host_owner_id === owner,
    seats: seats.map(seat => ({ name: seat.display_name, ready: match?.phase === 'SETUP' ? seat.setup_pick_json !== null : match?.phase === 'PREPARE' ? seat.ready_round === match.round : match?.phase === 'REPORT' && seat.ack_round === match.round, connected: isConnected(seat.last_seen_at, now), you: seat.owner_id === owner })),
    ...(match?.phase === 'REPORT' && room.report_deadline !== null ? { reportDeadline: room.report_deadline } : {}),
    ...(room.host_owner_id === owner ? { inviteCode: room.host_invite } : {}),
  } })
}
