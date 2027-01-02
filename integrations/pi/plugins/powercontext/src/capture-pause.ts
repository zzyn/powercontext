/*
 * Copyright (c) 2026 OceanBase.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 * http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

const PAUSED_SESSIONS = Symbol.for('powercontext.pi.capture-paused-sessions.v1')

/**
 * Whether each session that was ever paused still is. Pi creates the extension again when the session changes, and
 * evaluates its modules again on `/reload`. The pause is kept on the process, so neither one silently resumes a paused
 * session.
 */
function pausedSessions(): Map<string, boolean> {
  const shared = globalThis as { [PAUSED_SESSIONS]?: Map<string, boolean> }
  return (shared[PAUSED_SESSIONS] ??= new Map())
}

export function isCapturePaused(sessionId: string): boolean {
  return pausedSessions().get(sessionId) === true
}

export function setCapturePaused(sessionId: string, paused: boolean): void {
  if (paused || pausedSessions().has(sessionId)) pausedSessions().set(sessionId, paused)
}

export interface TurnCapture {
  /** Fixes whether the turn that this input starts may be captured, and returns the images to hand back to Pi. */
  receive<Image>(sessionId: string, images: readonly Image[] | undefined): Image[]
  /** Whether the turn that starts with these images may be captured. */
  allows(sessionId: string, images: readonly unknown[] | undefined): boolean
}

/**
 * Pi can compact the session, or run other extensions and turns, between receiving an input and starting its turn. A
 * pause or resume in that time applies to the next input, so the decision is made when Pi receives the input.
 *
 * Pi does not say which input starts a turn, and it rewrites the text of skills and prompt templates. It does pass the
 * image array that an input handler returns to the turn of that same input, so a new array for each input, empty or
 * not, identifies it.
 */
export function createTurnCapture(): TurnCapture {
  const decisions = new WeakMap<readonly unknown[], boolean>()
  return {
    receive(sessionId, images) {
      const own = [...(images ?? [])]
      decisions.set(own, !isCapturePaused(sessionId))
      return own
    },
    allows(sessionId, images) {
      // Another extension can replace the images. The input is then unknown, and it may have arrived during a pause
      // unless the session never had one.
      return (images && decisions.get(images)) ?? !pausedSessions().has(sessionId)
    },
  }
}
