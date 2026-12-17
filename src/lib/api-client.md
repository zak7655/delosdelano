# Frontend API client

Set `VITE_API_BASE_URL` to the backend **origin**, without `/api` or another path. For local
development, copy `.env.example` to `.env.local`; its value is:

```text
VITE_API_BASE_URL=http://localhost:8081
```

The client adds `/api` once, so `apiClient.post("/auth/login", ...)` calls
`http://localhost:8081/api/auth/login`. Set the same variable to the staging backend origin in the
staging build environment.

Every request declares whether it is public or protected. Public registration and login calls use
`{ auth: "public" }`. Protected calls use `{ auth: "required" }` and read the JWT from the in-memory
token holder. The token is never written to `localStorage` or `sessionStorage`. A page refresh or a
new tab therefore requires another login. Logout and account changes clear the in-memory token, authenticated user, and private feature state. Quiz results, plan progress, check-ins, focus history, and notifications remain session-only until their backend APIs are implemented. Legacy unowned `ap.*` browser records are preserved but ignored. Theme and sound preferences remain local. The backend does not currently revoke a JWT on logout or a password change, so an issued token remains valid until its configured expiry.

The client returns parsed JSON, returns `undefined` for HTTP 204, and throws `ApiError` for failures.
`ApiError.status` contains the HTTP status when the server responded. Callers decide how to display
validation errors, handle login 401 responses, or redirect after a protected request fails.
