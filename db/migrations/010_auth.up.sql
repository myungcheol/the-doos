CREATE SCHEMA identity;
CREATE TABLE identity.users (
    id text PRIMARY KEY, name text NOT NULL, email text NOT NULL UNIQUE,
    "emailVerified" boolean NOT NULL DEFAULT false, image text,
    role text NOT NULL DEFAULT 'member' CHECK (role IN ('member','admin')),
    "createdAt" timestamptz NOT NULL DEFAULT now(), "updatedAt" timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX one_admin ON identity.users(role) WHERE role='admin';
CREATE TABLE identity.sessions (
    id text PRIMARY KEY, "userId" text NOT NULL REFERENCES identity.users ON DELETE CASCADE,
    token text NOT NULL UNIQUE, "expiresAt" timestamptz NOT NULL,
    "ipAddress" text, "userAgent" text,
    "createdAt" timestamptz NOT NULL DEFAULT now(), "updatedAt" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX sessions_user ON identity.sessions("userId");
CREATE TABLE identity.user_accounts (
    id text PRIMARY KEY, "userId" text NOT NULL REFERENCES identity.users ON DELETE CASCADE,
    "accountId" text NOT NULL, "providerId" text NOT NULL,
    password text, "accessToken" text, "refreshToken" text, "idToken" text,
    "accessTokenExpiresAt" timestamptz, "refreshTokenExpiresAt" timestamptz, scope text,
    "createdAt" timestamptz NOT NULL DEFAULT now(), "updatedAt" timestamptz NOT NULL DEFAULT now(),
    UNIQUE ("providerId","accountId")
);
CREATE INDEX accounts_user ON identity.user_accounts("userId");
CREATE TABLE identity.verifications (
    id text PRIMARY KEY, identifier text NOT NULL, value text NOT NULL, "expiresAt" timestamptz NOT NULL,
    "createdAt" timestamptz NOT NULL DEFAULT now(), "updatedAt" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX verifications_identifier ON identity.verifications(identifier);
CREATE TABLE identity.rate_limits (
    id text PRIMARY KEY, key text NOT NULL UNIQUE, count integer NOT NULL, "lastRequest" bigint NOT NULL
);
INSERT INTO genealogy.schema_migrations(version,description) VALUES (10,'auth');
