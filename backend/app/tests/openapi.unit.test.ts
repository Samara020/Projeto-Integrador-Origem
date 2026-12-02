import request from "supertest";
import { auditDocumentedOperations, openapi } from "../src/openapi";

process.env.JWT_SECRET = "openapi-documentation-test-secret";
const app = require("../src/index").default as import("express").Application;

describe("documentação OpenAPI", () => {
  test("documenta todos os endpoints registrados na especificação", () => {
    expect(openapi.openapi).toBe("3.1.0");
    expect(auditDocumentedOperations()).toEqual([]);
    expect(Object.keys(openapi.paths ?? {}).length).toBeGreaterThanOrEqual(70);

    for (const [path, pathItem] of Object.entries(openapi.paths ?? {})) {
      for (const method of ["get", "post", "put", "delete"] as const) {
        const operation = pathItem?.[method];
        if (!operation) continue;

        for (const parameter of path.matchAll(/\{([^}]+)\}/g)) {
          expect(operation.parameters).toContainEqual(
            expect.objectContaining({
              in: "path",
              name: parameter[1],
              required: true,
            })
          );
        }

        if (operation["x-required-roles"]) {
          expect(operation.security).toEqual([{ bearerAuth: [] }]);
        }
      }
    }
  });

  test("retorna o documento JSON e serve a interface Swagger UI", async () => {
    const specification = await request(app)
      .get("/openapi.json")
      .expect("Content-Type", /application\/json/)
      .expect(200);

    expect(specification.body.openapi).toBe("3.1.0");
    expect(specification.body.paths["/produtos/{id}"].get).toBeDefined();
    expect(specification.body.paths["/pedidos/{id}"].get).toBeDefined();

    const docs = await request(app).get("/docs/").expect(200);
    expect(docs.headers["content-security-policy"]).toContain("'unsafe-inline'");
    expect(docs.text).toContain("swagger-ui");
    await request(app)
      .get("/docs/swagger-ui.css")
      .expect("Content-Type", /text\/css/)
      .expect(200);
  });

  test("referencia schemas existentes e documenta as divergências conhecidas", () => {
    expect(openapi.components?.schemas?.ProductCreate).toBeDefined();
    expect(openapi.components?.schemas?.Payment).toBeDefined();

    const addCartItem = openapi.paths?.["/carrinho/itens"]?.post;
    expect(addCartItem?.requestBody).toBeDefined();
    expect(addCartItem?.description).toContain("não aplica esse default");

    const products = openapi.paths?.["/produtos"]?.get;
    expect(products?.description).toContain("avaliacaoMin");

    const demoPurchase = openapi.paths?.["/demo/compras"]?.post;
    expect(demoPurchase?.["x-known-issue"]).toContain("Express 4");

    expect(openapi.paths?.["/artesao/pedidos/{id}/status"]?.put?.responses?.["200"])
      .toMatchObject({
        content: {
          "application/json": {
            example: {
              id: "3001",
              statusProducao: "ENVIADO",
              codigoRastreio: "AB123456789BR",
            },
          },
        },
      });

    expect(openapi.paths?.["/pagamentos"]?.post?.responses?.["402"])
      .toMatchObject({
        content: {
          "application/json": {
            example: {
              reservaLiberada: true,
              motivo: "Pagamento recusado pela operadora.",
            },
          },
        },
      });
  });

  test("todas as operações têm respostas e referências de schema resolvidas", () => {
    const schemaNames = new Set(Object.keys(openapi.components?.schemas ?? {}));
    const inspect = (value: unknown): void => {
      if (Array.isArray(value)) {
        value.forEach(inspect);
        return;
      }
      if (!value || typeof value !== "object") return;

      const object = value as Record<string, unknown>;
      if (typeof object.$ref === "string") {
        expect(object.$ref).toMatch(/^#\/components\/schemas\//);
        expect(schemaNames.has(object.$ref.split("/").at(-1) ?? "")).toBe(true);
      }
      Object.values(object).forEach(inspect);
    };

    for (const pathItem of Object.values(openapi.paths ?? {})) {
      for (const method of ["get", "post", "put", "delete"] as const) {
        const operation = pathItem?.[method];
        if (!operation) continue;

        expect(operation.summary).toBeTruthy();
        expect(operation.description).toBeTruthy();
        expect(Object.keys(operation.responses ?? {}).length).toBeGreaterThan(0);
        inspect(operation);
      }
    }

    inspect(openapi.components?.schemas);
  });
});
