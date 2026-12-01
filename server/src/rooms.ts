import { createHash, randomInt } from 'node:crypto'
import { RoomResponseSchema } from '@tc/contracts'
import type { Db } from './db.ts'
import { isConnected } from './pvp-barrier.ts'

const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
export const inviteCode = () => Array.from({ length: 8 }, () => alphabet[randomInt(alphabet.length)]).join('')
export const inviteHash = (code: string) => createHash('sha256').update(code).digest('hex')

export async function roomView(db: Db, id: string, owner: string, now: number) {
  const room = await db.get<any>('SELECT * FROM rooms WHERE match_id=?', id)
  // Seats are assigned player_1 through player_8 and never removed, preserving insertion order.
  const seats = await db.all<any>('SELECT * FROM room_seats WHERE match_id=? ORDER BY company_id', id)
  const own = seats.find(seat => seat.owner_id === owner)
  if (!room || !own) return undefined
  const match = await db.get<{ phase: string; round: number; config_json: string }>('SELECT phase, round, config_json FROM matches WHERE id=?', id)
  const weeks = match ? JSON.parse(match.config_json).weeks : room.weeks
  return RoomResponseSchema.parse({ room: {
    matchId: id, status: room.status, isHost: room.host_owner_id === owner,
    ...(weeks == null ? {} : { weeks }),
    seats: seats.map(seat => ({ name: seat.display_name, ready: match?.phase === 'SETUP' ? seat.setup_pick_json !== null : match?.phase === 'PREPARE' ? seat.ready_round === match.round : match?.phase === 'REPORT' && seat.ack_round === match.round, connected: isConnected(seat.last_seen_at, now), you: seat.owner_id === owner })),
    ...(match?.phase === 'SETUP' && own.setup_pick_json ? { yourPick: JSON.parse(own.setup_pick_json) } : {}),
    ...(match?.phase === 'REPORT' && room.report_deadline !== null ? { reportDeadline: room.report_deadline } : {}),
    ...(room.host_owner_id === owner ? { inviteCode: room.host_invite } : {}),
  } })
}
