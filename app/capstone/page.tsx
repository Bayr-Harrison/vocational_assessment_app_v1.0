import type { Metadata } from 'next'
import CapstoneExplorer from '@/components/CapstoneExplorer'

export const metadata: Metadata = { title: 'Capstone results | IATC Riyadh' }

export default function CapstonePage() {
  return (
    <>
      <div className="page-title">
        <h1>Capstone results</h1>
        <p>
          Capstone task results by student, batch and capstone. Student details come from the student list. Choose
          your filters, then click Show results.
        </p>
      </div>
      <CapstoneExplorer />
    </>
  )
}
