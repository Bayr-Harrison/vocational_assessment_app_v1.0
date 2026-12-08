import { redirect } from 'next/navigation'

// The theory results page is the landing page.
export default function Home() {
  redirect('/theory')
}
