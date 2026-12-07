using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Kumi.Knowledge.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddSites : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "sites",
                schema: "knowledge",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false),
                    organization_id = table.Column<Guid>(type: "uuid", nullable: false),
                    number = table.Column<long>(type: "bigint", nullable: false),
                    name = table.Column<string>(type: "character varying(100)", maxLength: 100, nullable: false),
                    url = table.Column<string>(type: "character varying(2048)", maxLength: 2048, nullable: true),
                    description = table.Column<string>(type: "character varying(50000)", maxLength: 50000, nullable: true),
                    description_revision = table.Column<long>(type: "bigint", nullable: false, defaultValue: 0L),
                    description_updated_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    description_updated_by = table.Column<Guid>(type: "uuid", nullable: true),
                    archived_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    archived_by = table.Column<Guid>(type: "uuid", nullable: true),
                    created_by = table.Column<Guid>(type: "uuid", nullable: false),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    updated_by = table.Column<Guid>(type: "uuid", nullable: false),
                    updated_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_sites", x => x.id);
                });

            migrationBuilder.CreateTable(
                name: "site_items",
                schema: "knowledge",
                columns: table => new
                {
                    site_id = table.Column<Guid>(type: "uuid", nullable: false),
                    item_id = table.Column<Guid>(type: "uuid", nullable: false),
                    organization_id = table.Column<Guid>(type: "uuid", nullable: false),
                    linked_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    linked_by = table.Column<Guid>(type: "uuid", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_site_items", x => new { x.site_id, x.item_id });
                    table.ForeignKey(
                        name: "fk_site_items_sites_site_id",
                        column: x => x.site_id,
                        principalSchema: "knowledge",
                        principalTable: "sites",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "site_projects",
                schema: "knowledge",
                columns: table => new
                {
                    site_id = table.Column<Guid>(type: "uuid", nullable: false),
                    project_id = table.Column<Guid>(type: "uuid", nullable: false),
                    organization_id = table.Column<Guid>(type: "uuid", nullable: false),
                    linked_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    linked_by = table.Column<Guid>(type: "uuid", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_site_projects", x => new { x.site_id, x.project_id });
                    table.ForeignKey(
                        name: "fk_site_projects_sites_site_id",
                        column: x => x.site_id,
                        principalSchema: "knowledge",
                        principalTable: "sites",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                });

            // EF 宣告不了運算式索引，同名（不分大小寫）的唯一性靠它擋住繞過服務寫入的情況；Down 刪掉資料表時索引一起沒有。
            migrationBuilder.Sql(
                "CREATE UNIQUE INDEX ux_sites_organization_lower_name ON knowledge.sites (organization_id, lower(name));");

            migrationBuilder.CreateIndex(
                name: "ix_site_items_organization_id_item_id",
                schema: "knowledge",
                table: "site_items",
                columns: new[] { "organization_id", "item_id" });

            migrationBuilder.CreateIndex(
                name: "ix_site_projects_organization_id_project_id",
                schema: "knowledge",
                table: "site_projects",
                columns: new[] { "organization_id", "project_id" });

            migrationBuilder.CreateIndex(
                name: "ix_sites_organization_id_number",
                schema: "knowledge",
                table: "sites",
                columns: new[] { "organization_id", "number" },
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "site_items",
                schema: "knowledge");

            migrationBuilder.DropTable(
                name: "site_projects",
                schema: "knowledge");

            migrationBuilder.DropTable(
                name: "sites",
                schema: "knowledge");
        }
    }
}
