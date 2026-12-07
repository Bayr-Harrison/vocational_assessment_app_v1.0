import Explorer from '@/components/Explorer'

export default function Home() {
  return (
    <>
      <div className="page-title">
        <h1>Exam results</h1>
        <p>
          Narrow down by student, exam or result, then show up to 200 matching rows. Choosing a value in
          one filter narrows the choices in the others.
        </p>
      </div>
      <Explorer />
    </>
  )
}
