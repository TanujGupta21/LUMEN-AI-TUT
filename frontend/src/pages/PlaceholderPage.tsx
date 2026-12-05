import { Link } from 'react-router-dom'
import { Badge, Button, Card, PageHeader } from '@/components'

export interface PlaceholderPageProps {
  title: string
  description: string
}

export function PlaceholderPage({ title, description }: PlaceholderPageProps) {
  return (
    <div>
      <PageHeader
        title={title}
        description={description}
        badge={<Badge variant="neutral">Planned Route</Badge>}
      />

      <Card className="max-w-xl">
        <p className="text-sm leading-relaxed text-[#4B6858]">
          This route is wired in React Router and shares the global Lumen layout shell. Page
          implementation is intentionally deferred to upcoming steps.
        </p>
        <div className="mt-5 flex flex-wrap gap-3">
          <Link to="/dashboard">
            <Button variant="outline" size="sm">
              Back to Dashboard
            </Button>
          </Link>
          <Link to="/">
            <Button variant="ghost" size="sm">
              Back to Home
            </Button>
          </Link>
        </div>
      </Card>
    </div>
  )
}

export function NotFoundPage() {
  return (
    <div>
      <PageHeader
        title="Page Not Found"
        description="We couldn’t find the page you were looking for."
        badge={<Badge variant="neutral">404</Badge>}
      />

      <Card className="max-w-xl">
        <p className="text-sm leading-relaxed text-[#4B6858]">
          The link may be incorrect or the page may have moved. Return to your
          workspace or head back to the Lumen homepage.
        </p>
        <div className="mt-5 flex flex-wrap gap-3">
          <Link to="/dashboard">
            <Button variant="primary" size="sm">
              Back to Dashboard
            </Button>
          </Link>
          <Link to="/">
            <Button variant="outline" size="sm">
              Back to Home
            </Button>
          </Link>
        </div>
      </Card>
    </div>
  )
}
