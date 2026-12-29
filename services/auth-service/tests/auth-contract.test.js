const { User } = require("../.auth-test-dist/models/user.model");
const { Permission } = require("../.auth-test-dist/models/permission.model");
const { Role } = require("../.auth-test-dist/models/role.model");
const { Session } = require("../.auth-test-dist/models/session.model");

jest.mock("dotenv", () => ({ config: jest.fn() }));

const fixture = {
  email: " FIXTURE@EXAMPLE.INVALID ",
  firstName: " Synthetic ",
  lastName: " User ",
};

describe("user schema contract", () => {
  test("normalizes input and assigns only the default user role, without verification or MFA", async () => {
    const user = new User(fixture);
    await expect(user.validate()).resolves.toBeUndefined();
    expect(user.email).toBe("fixture@example.invalid");
    expect(user.firstName).toBe("Synthetic");
    expect(user.lastName).toBe("User");
    expect([...user.roles]).toEqual(["user"]);
    expect([...user.permissions]).toEqual([]);
    expect(user.isVerified).toBe(false);
    expect(user.isMfaEnabled).toBe(false);
  });
  test("does not replace an explicitly assigned role", () => {
    expect([...new User({ ...fixture, roles: ["guest"] }).roles]).toEqual([
      "guest",
    ]);
  });
  test("respects an explicitly empty roles list", () => {
    expect([...new User({ ...fixture, roles: [] }).roles]).toEqual([]);
  });
  test("rejects a missing required email", async () => {
    await expect(
      new User({ firstName: "Synthetic", lastName: "User" }).validate()
    ).rejects.toMatchObject({ errors: { email: expect.anything() } });
  });
  test("keeps credentials private in default projections and JSON", () => {
    const user = new User({
      ...fixture,
      password: "SYNTHETIC_ONLY",
      mfaSecret: "SYNTHETIC_ONLY",
      __v: 2,
    });
    expect(User.schema.path("password").options.select).toBe(false);
    expect(User.schema.path("mfaSecret").options.select).toBe(false);
    const json = user.toJSON();
    expect(json.email).toBe("fixture@example.invalid");
    for (const field of ["password", "mfaSecret", "__v"])
      expect(json).not.toHaveProperty(field);
  });
  test("rejects undocumented OAuth provider values", async () => {
    const user = new User({
      ...fixture,
      oauthProviders: [
        {
          provider: "untrusted",
          providerId: "fake",
          email: "fixture@example.invalid",
          displayName: "Synthetic",
        },
      ],
    });
    await expect(user.validate()).rejects.toMatchObject({
      errors: { "oauthProviders.0.provider": expect.anything() },
    });
  });
});

describe("permission and role schema contract", () => {
  test.each(["create", "read", "update", "delete", "manage"])(
    "accepts supported action %s",
    async (action) => {
      await expect(
        new Permission({
          name: "fixture",
          resource: "synthetic",
          description: "Fixture",
          action,
        }).validate()
      ).resolves.toBeUndefined();
    }
  );
  test("rejects an unsupported action", async () => {
    await expect(
      new Permission({
        name: "fixture",
        resource: "synthetic",
        description: "Fixture",
        action: "untrusted",
      }).validate()
    ).rejects.toMatchObject({ errors: { action: expect.anything() } });
  });
  test("role is non-system by default", () => {
    expect(new Role({ name: "fixture", description: "Fixture" }).isSystem).toBe(
      false
    );
  });
  test("document deletion of a system role fails before any database operation", async () => {
    const deleteOne = jest
      .spyOn(Role.collection, "deleteOne")
      .mockRejectedValue(new Error("Unexpected database operation"));
    try {
      await expect(
        new Role({
          name: "fixture",
          description: "Fixture",
          isSystem: true,
        }).deleteOne()
      ).rejects.toThrow("Cannot delete system role");
      expect(deleteOne).not.toHaveBeenCalled();
    } finally {
      deleteOne.mockRestore();
    }
  });
});

describe("session schema contract", () => {
  const base = {
    userId: "synthetic-owner",
    token: "SYNTHETIC",
    refreshToken: "SYNTHETIC_REFRESH",
    ipAddress: "192.0.2.1",
    userAgent: "fixture",
    expiresAt: new Date("2030-01-01T00:00:00Z"),
  };
  test("new session defaults to active and a valid expiry is required", async () => {
    const session = new Session(base);
    expect(session.isActive).toBe(true);
    await expect(session.validate()).resolves.toBeUndefined();
    await expect(
      new Session({ ...base, expiresAt: undefined }).validate()
    ).rejects.toMatchObject({ errors: { expiresAt: expect.anything() } });
  });
  test("requires unique token indexes and a TTL index for expiry", () => {
    const indexes = Session.schema.indexes();
    expect(indexes).toContainEqual([
      { token: 1 },
      expect.objectContaining({ unique: true }),
    ]);
    expect(indexes).toContainEqual([
      { refreshToken: 1 },
      expect.objectContaining({ unique: true }),
    ]);
    expect(indexes).toContainEqual([
      { expiresAt: 1 },
      expect.objectContaining({ expireAfterSeconds: 0 }),
    ]);
  });
});

describe("OAuth failure URL contract", () => {
  const original = process.env.FRONTEND_URL;
  afterEach(() => {
    if (original === undefined) delete process.env.FRONTEND_URL;
    else process.env.FRONTEND_URL = original;
  });
  test.each([undefined, "", "https://frontend.example.invalid"])(
    "uses configured or fallback origin (%s)",
    (value) => {
      if (value === undefined) delete process.env.FRONTEND_URL;
      else process.env.FRONTEND_URL = value;
      jest.isolateModules(() => {
        const { oauthConfig } = require("../.auth-test-dist/config/oauth.config");
        const origin = value || "http://localhost:3001";
        expect(oauthConfig.successRedirect).toBe(origin);
        expect(oauthConfig.failureRedirect).toBe(
          `${origin}/login?error=oauth_failed`
        );
      });
    }
  );
});
