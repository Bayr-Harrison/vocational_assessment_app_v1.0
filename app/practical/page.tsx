import type { Metadata } from 'next'
import PracticalExplorer from '@/components/PracticalExplorer'

export const metadata: Metadata = { title: 'Practical results | IATC Riyadh' }

export default function PracticalPage() {
  return (
    <>
      <div className="page-title">
        <h1>Practical results</h1>
        <p>
          Practical task batches and their validated results. The batch log shows where every batch is in the
          process, including batches that have not been sent to operations yet. The results show the validated
          scores once a batch has been sent.
        </p>
      </div>
      <PracticalExplorer />
    </>
  )
}
