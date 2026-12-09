import { Request, Response } from "express";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { pool } from "../config/database";

const createSchema = z.object({
  name: z.string().trim().min(2).max(60),
  maxPlayers: z.number().int().min(2).max(12).optional().default(6)
});
const joinSchema = z.object({ code: z.string().trim().min(4).max(12) });
const estimateSchema = z.object({ value: z.number().finite().min(0).max(1_000_000_000_000) });

async function createUniqueCode(client: any): Promise<string> {
  for (let attempt = 0; attempt < 12; attempt++) {
    const code = randomBytes(4).toString("hex").slice(0, 6).toUpperCase();
    const existing = await client.query("select 1 from public.rooms where code=$1", [code]);
    if (existing.rowCount === 0) return code;
  }
  throw new Error("Could not generate a room code. Please try again.");
}

async function roomMembers(roomId: string) {
  const result = await pool.query(
    'select user_id as "userId",display_name as "displayName",score from public.room_players where room_id=$1 order by joined_at',
    [roomId]
  );
  return result.rows;
}

export async function createRoom(req: Request, res: Response) {
  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Enter a room name between 2 and 60 characters." });
  const client = await pool.connect();
  try {
    await client.query("begin");
    const profile = await client.query("select display_name from public.player_profiles where user_id=$1", [req.auth!.userId]);
    if (!profile.rows[0]) {
      await client.query("rollback");
      return res.status(404).json({ error: "Your player profile was not found. Please sign in again." });
    }
    const code = await createUniqueCode(client);
    const result = await client.query(
      'insert into public.rooms(code,name,host_id,max_players) values($1,$2,$3,$4) returning id,code,name,host_id as "hostId",status,max_players as "maxPlayers",current_round as "currentRound",created_at as "createdAt"',
      [code, parsed.data.name, req.auth!.userId, parsed.data.maxPlayers]
    );
    const room = result.rows[0];
    await client.query("insert into public.room_players(room_id,user_id,display_name) values($1,$2,$3)", [room.id, req.auth!.userId, profile.rows[0].display_name]);
    await client.query("commit");
    return res.status(201).json({ room, players: [{ userId: req.auth!.userId, displayName: profile.rows[0].display_name, score: 0 }] });
  } catch (error: any) {
    await client.query("rollback");
    console.error("Create room failed:", error);
    if (error?.code === "23505") return res.status(409).json({ error: "Room code collision. Please try again." });
    return res.status(500).json({ error: "Could not create the room. Please try again." });
  } finally { client.release(); }
}

export async function joinRoom(req: Request, res: Response) {
  const parsed = joinSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Enter a valid room code." });
  const client = await pool.connect();
  try {
    await client.query("begin");
    const result = await client.query(
      'select id,code,name,host_id as "hostId",status,max_players as "maxPlayers",current_round as "currentRound",created_at as "createdAt" from public.rooms where code=$1 for update',
      [parsed.data.code.toUpperCase()]
    );
    const room = result.rows[0];
    if (!room) { await client.query("rollback"); return res.status(404).json({ error: "Room not found. Check the code and try again." }); }
    const existing = await client.query("select id from public.room_players where room_id=$1 and user_id=$2", [room.id, req.auth!.userId]);
    if (!existing.rowCount) {
      if (!["lobby", "estimating"].includes(room.status)) { await client.query("rollback"); return res.status(409).json({ error: "This game has progressed past the join window." }); }
      const count = await client.query("select count(*)::int as count from public.room_players where room_id=$1", [room.id]);
      if (count.rows[0].count >= room.maxPlayers) { await client.query("rollback"); return res.status(409).json({ error: "This room is full." }); }
      const profile = await client.query("select display_name from public.player_profiles where user_id=$1", [req.auth!.userId]);
      if (!profile.rows[0]) { await client.query("rollback"); return res.status(404).json({ error: "Your player profile was not found." }); }
      await client.query("insert into public.room_players(room_id,user_id,display_name) values($1,$2,$3)", [room.id, req.auth!.userId, profile.rows[0].display_name]);
    }
    const players = await client.query('select user_id as "userId",display_name as "displayName",score from public.room_players where room_id=$1 order by joined_at', [room.id]);
    await client.query("commit");
    return res.json({ room, players: players.rows });
  } catch (error) {
    await client.query("rollback");
    console.error("Join room failed:", error);
    return res.status(500).json({ error: "Could not join the room. Please try again." });
  } finally { client.release(); }
}

export async function getRoom(req: Request, res: Response) {
  try {
    const result = await pool.query(
      `select r.id,r.code,r.name,r.host_id as "hostId",r.status,r.max_players as "maxPlayers",
              r.current_round as "currentRound",r.created_at as "createdAt",r.current_question_id as "currentQuestionId"
       from public.rooms r join public.room_players me on me.room_id=r.id
       where r.code=$1 and me.user_id=$2`,
      [String(req.params.code).toUpperCase(), req.auth!.userId]
    );
    const room = result.rows[0];
    if (!room) return res.status(404).json({ error: "Room not found or you are not a member." });
    const players = await roomMembers(room.id);
    let round: any = null;
    if (room.currentRound > 0) {
      const current = await pool.query(
        `select rd.id,rd.round_number as "roundNumber",rd.status,q.prompt,q.unit,
                case when rd.status='revealed' then q.answer else null end as answer,
                (select count(*)::int from public.estimates e where e.round_id=rd.id) as "submittedCount",
                exists(select 1 from public.estimates e where e.round_id=rd.id and e.user_id=$2) as "hasSubmitted"
         from public.rounds rd join public.questions q on q.id=rd.question_id
         where rd.room_id=$1 order by rd.round_number desc limit 1`,
        [room.id, req.auth!.userId]
      );
      round = current.rows[0] || null;
      if (round?.status === "revealed") {
        const results = await pool.query(
          `select rp.user_id as "userId",rp.display_name as "displayName",e.value as estimate,q.answer as "correctAnswer",
             case when e.value=q.answer then 100 else greatest(0,100-round(abs(e.value-q.answer)/greatest(q.answer,1)*100)::integer) end as points,
             rp.score as "totalScore"
           from public.room_players rp cross join public.rounds rd join public.questions q on q.id=rd.question_id
           left join public.estimates e on e.round_id=rd.id and e.user_id=rp.user_id
           where rp.room_id=$1 and rd.id=$2 order by (e.value is null),abs(coalesce(e.value,0)-q.answer)`,
          [room.id, round.id]
        );
        round.results = results.rows;
      }
    }
    return res.json({ room, players, round });
  } catch (error) {
    console.error("Load room failed:", error);
    return res.status(500).json({ error: "Could not load this room." });
  }
}

export async function startRound(req: Request, res: Response) {
  const client = await pool.connect();
  try {
    await client.query("begin");
    const roomResult = await client.query("select * from public.rooms where code=$1 for update", [String(req.params.code).toUpperCase()]);
    const room = roomResult.rows[0];
    if (!room) { await client.query("rollback"); return res.status(404).json({ error: "Room not found." }); }
    if (room.host_id !== req.auth!.userId) { await client.query("rollback"); return res.status(403).json({ error: "Only the host can start a round." }); }
    if (!["lobby","revealed"].includes(room.status)) { await client.query("rollback"); return res.status(409).json({ error: "Finish the current round before starting another." }); }
    const questionResult = await client.query(
      `select q.id,q.prompt,q.unit from public.questions q join public.decks d on d.id=q.deck_id
       where d.is_public=true order by random() limit 1`
    );
    if (!questionResult.rows[0]) { await client.query("rollback"); return res.status(503).json({ error: "No questions are available yet." }); }
    const question = questionResult.rows[0];
    const roundResult = await client.query(
      "insert into public.rounds(room_id,round_number,question_id,status) values($1,$2,$3,'estimating') returning id,round_number as \"roundNumber\",status,started_at as \"startedAt\"",
      [room.id, room.current_round + 1, question.id]
    );
    await client.query("update public.rooms set status='estimating',current_round=$2,current_question_id=$3,updated_at=now() where id=$1", [room.id, room.current_round + 1, question.id]);
    await client.query("commit");
    return res.status(201).json({ round: { ...roundResult.rows[0], prompt: question.prompt, unit: question.unit } });
  } catch (error) {
    await client.query("rollback");
    console.error("Start round failed:", error);
    return res.status(500).json({ error: "Could not start the round." });
  } finally { client.release(); }
}

export async function submitEstimate(req: Request, res: Response) {
  const parsed = estimateSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Enter a valid non-negative estimate." });
  const client = await pool.connect();
  try {
    await client.query("begin");
    const roundResult = await client.query(
      `select rd.id,rd.room_id,rd.status from public.rooms r
       join public.room_players rp on rp.room_id=r.id and rp.user_id=$2
       join public.rounds rd on rd.room_id=r.id
       where r.code=$1 order by rd.round_number desc limit 1
       for update of r,rd`,
      [String(req.params.code).toUpperCase(), req.auth!.userId]
    );
    const round = roundResult.rows[0];
    if (!round) { await client.query("rollback"); return res.status(404).json({ error: "Room or active round not found." }); }
    if (round.status !== "estimating") { await client.query("rollback"); return res.status(409).json({ error: "This round is not accepting estimates." }); }
    await client.query(
      `insert into public.estimates(round_id,room_id,user_id,value) values($1,$2,$3,$4)
       on conflict(round_id,user_id) do update set value=excluded.value,created_at=now()`,
      [round.id, round.room_id, req.auth!.userId, parsed.data.value]
    );
    await client.query("commit");
    return res.json({ saved: true });
  } catch (error) {
    await client.query("rollback");
    console.error("Submit estimate failed:", error);
    return res.status(500).json({ error: "Could not save your estimate." });
  } finally { client.release(); }
}

export async function revealRound(req: Request, res: Response) {
  const client = await pool.connect();
  try {
    await client.query("begin");
    const roomResult = await client.query("select * from public.rooms where code=$1 for update", [String(req.params.code).toUpperCase()]);
    const room = roomResult.rows[0];
    if (!room) { await client.query("rollback"); return res.status(404).json({ error: "Room not found." }); }
    if (room.host_id !== req.auth!.userId) { await client.query("rollback"); return res.status(403).json({ error: "Only the host can reveal results." }); }
    const roundResult = await client.query(
      "select * from public.rounds where room_id=$1 order by round_number desc limit 1 for update",
      [room.id]
    );
    const round = roundResult.rows[0];
    if (!round || round.status !== "estimating") { await client.query("rollback"); return res.status(409).json({ error: "There is no active round to reveal." }); }
    const answerResult = await client.query("select answer from public.questions where id=$1", [round.question_id]);
    const answer = Number(answerResult.rows[0].answer);
    await client.query("update public.rounds set status='revealed',revealed_at=now() where id=$1", [round.id]);
    await client.query("update public.rooms set status='revealed',updated_at=now() where id=$1", [room.id]);
    await client.query(
      `update public.room_players rp set score=rp.score+s.points
       from (select e.user_id,case when e.value=$2 then 100 else greatest(0,100-round(abs(e.value-$2)/greatest($2,1)*100)::integer) end as points
             from public.estimates e where e.round_id=$1) s
       where rp.room_id=$3 and rp.user_id=s.user_id`,
      [round.id, answer, room.id]
    );
    await client.query("commit");
    return res.json({ revealed: true, answer });
  } catch (error) {
    await client.query("rollback");
    console.error("Reveal round failed:", error);
    return res.status(500).json({ error: "Could not reveal this round." });
  } finally { client.release(); }
}

export async function leaveRoom(req: Request, res: Response) {
  const client = await pool.connect();
  try {
    await client.query("begin");
    const result = await client.query("select id,host_id,status from public.rooms where code=$1 for update", [String(req.params.code).toUpperCase()]);
    const room = result.rows[0];
    if (!room) { await client.query("rollback"); return res.status(404).json({ error: "Room not found." }); }
    const membership = await client.query("select id from public.room_players where room_id=$1 and user_id=$2", [room.id, req.auth!.userId]);
    if (!membership.rowCount) { await client.query("rollback"); return res.status(404).json({ error: "You are not in this room." }); }
    if (room.host_id === req.auth!.userId) {
      const nextHost = await client.query("select user_id from public.room_players where room_id=$1 and user_id<>$2 order by joined_at limit 1", [room.id, req.auth!.userId]);
      if (!nextHost.rows[0] || room.status === "lobby") {
        await client.query("delete from public.rooms where id=$1", [room.id]);
        await client.query("commit");
        return res.json({ left: true, roomClosed: true });
      }
      await client.query("update public.rooms set host_id=$2,updated_at=now() where id=$1", [room.id, nextHost.rows[0].user_id]);
    }
    await client.query("delete from public.room_players where room_id=$1 and user_id=$2", [room.id, req.auth!.userId]);
    await client.query("commit");
    return res.json({ left: true, roomClosed: false });
  } catch (error) {
    await client.query("rollback");
    console.error("Leave room failed:", error);
    return res.status(500).json({ error: "Could not leave the room." });
  } finally { client.release(); }
}

export async function finishRoom(req: Request, res: Response) {
  const client = await pool.connect();
  try {
    await client.query("begin");
    const result = await client.query("select id,host_id,status from public.rooms where code=$1 for update", [String(req.params.code).toUpperCase()]);
    const room = result.rows[0];
    if (!room) { await client.query("rollback"); return res.status(404).json({ error: "Room not found." }); }
    if (room.host_id !== req.auth!.userId) { await client.query("rollback"); return res.status(403).json({ error: "Only the host can finish the game." }); }
    if (!["lobby","revealed"].includes(room.status)) { await client.query("rollback"); return res.status(409).json({ error: "Reveal the current round before finishing the game." }); }
    await client.query("update public.rooms set status='finished',updated_at=now() where id=$1", [room.id]);
    await client.query("commit");
    return res.json({ finished: true });
  } catch (error) {
    await client.query("rollback");
    console.error("Finish room failed:", error);
    return res.status(500).json({ error: "Could not finish this game." });
  } finally { client.release(); }
}
