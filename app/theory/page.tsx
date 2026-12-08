import type { Metadata } from 'next'
import Explorer from '@/components/Explorer'

export const metadata: Metadata = { title: 'Theory results | IATC Riyadh' }

export default function TheoryPage() {
  return (
    <>
      <div className="page-title">
        <h1>Theory results</h1>
        <p>
          Summative exam results. Narrow down by student, exam or result, then show matching rows. Choosing a
          value in one filter narrows the choices in the others.
        </p>
      </div>
      <Explorer />
    </>
  )
}
