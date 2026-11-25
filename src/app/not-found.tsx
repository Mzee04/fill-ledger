import Link from "next/link";

export default function NotFound() {
  return (
    <div className="card" style={{ maxWidth: 640 }}>
      <h1 style={{ fontSize: 22 }}>Not found</h1>
      <p>That client, order or share link does not exist, or the link has expired.</p>
      <Link className="btn" href="/">
        Back to overview
      </Link>
    </div>
  );
}
