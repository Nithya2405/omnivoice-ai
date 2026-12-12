import fs from 'node:fs'
import { createFileRoute } from '@tanstack/react-router'
import { verifySignedRecordingRequest } from '~/server/recordings'

export const Route = createFileRoute('/api/recordings/$filename')({
  server: {
    handlers: {
      GET: async ({ params, request }) => {
        const url = new URL(request.url)
        const expires = url.searchParams.get('expires')
        const sig = url.searchParams.get('sig')
        const filePath = verifySignedRecordingRequest(params.filename, expires, sig)
        if (!filePath) {
          return new Response('Unauthorized or expired recording URL', { status: 403 })
        }
        const buffer = fs.readFileSync(filePath)
        const contentType = filePath.endsWith('.wav') ? 'audio/wav' : 'audio/webm'
        return new Response(buffer, {
          status: 200,
          headers: {
            'Content-Type': contentType,
            'Cache-Control': 'private, no-store',
          },
        })
      },
    },
  },
})
