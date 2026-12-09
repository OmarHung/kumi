using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Kumi.Identity.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddLocales : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "locale",
                schema: "identity",
                table: "people",
                type: "character varying(16)",
                maxLength: 16,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "default_locale",
                schema: "identity",
                table: "organizations",
                type: "character varying(16)",
                maxLength: 16,
                nullable: false,
                defaultValue: "zh-Hant");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "locale",
                schema: "identity",
                table: "people");

            migrationBuilder.DropColumn(
                name: "default_locale",
                schema: "identity",
                table: "organizations");
        }
    }
}
