package database

import (
	"fmt"
	"strings"
	"time"

	"xtrabackup-web/internal/model"
)

// EscapeIdentifier escapes backticks in MySQL identifier names
func EscapeIdentifier(name string) string {
	return strings.ReplaceAll(name, "`", "``")
}

// DumpSchema generates complete DDL statements for all tables in a database
func DumpSchema(conn model.Connection, dbName string) (string, []string, error) {
	db, err := OpenDB(conn, dbName)
	if err != nil {
		return "", nil, err
	}
	defer db.Close()

	tables, err := ListTables(conn, dbName)
	if err != nil {
		return "", nil, err
	}

	var sb strings.Builder
	sb.WriteString("-- XtraBackup-Web Generated Schema\n")
	sb.WriteString(fmt.Sprintf("-- Source Database: %s\n", dbName))
	sb.WriteString(fmt.Sprintf("-- Generated At: %s\n\n", time.Now().UTC().Format(time.RFC3339)))
	sb.WriteString("SET FOREIGN_KEY_CHECKS = 0;\n\n")

	for _, tbl := range tables {
		escapedTbl := EscapeIdentifier(tbl)
		row := db.QueryRow(fmt.Sprintf("SHOW CREATE TABLE `%s`;", escapedTbl))
		var tableName, createStmt string
		if err := row.Scan(&tableName, &createStmt); err != nil {
			return "", nil, fmt.Errorf("failed to get create statement for table %s: %w", tbl, err)
		}

		sb.WriteString(fmt.Sprintf("DROP TABLE IF EXISTS `%s`;\n", escapedTbl))
		sb.WriteString(createStmt + ";\n\n")
	}

	sb.WriteString("SET FOREIGN_KEY_CHECKS = 1;\n")
	return sb.String(), tables, nil
}

// EnsureDatabase creates the database if it doesn't exist
func EnsureDatabase(conn model.Connection, dbName string) error {
	db, err := OpenDB(conn, "")
	if err != nil {
		return err
	}
	defer db.Close()

	query := fmt.Sprintf("CREATE DATABASE IF NOT EXISTS `%s` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;", EscapeIdentifier(dbName))
	_, err = db.Exec(query)
	return err
}

// ExecuteScript executes a multi-statement SQL script in the specified database
func ExecuteScript(conn model.Connection, dbName string, script string) error {
	db, err := OpenDB(conn, dbName)
	if err != nil {
		return err
	}
	defer db.Close()

	rows, err := db.Query(script)
	if err != nil {
		return err
	}
	defer rows.Close()

	for rows.NextResultSet() {
	}
	return rows.Err()
}

// DiscardTablespace runs ALTER TABLE `table` DISCARD TABLESPACE
func DiscardTablespace(conn model.Connection, dbName, tableName string) error {
	db, err := OpenDB(conn, dbName)
	if err != nil {
		return err
	}
	defer db.Close()

	query := fmt.Sprintf("SET FOREIGN_KEY_CHECKS = 0; ALTER TABLE `%s` DISCARD TABLESPACE;", EscapeIdentifier(tableName))
	_, err = db.Exec(query)
	return err
}

// ImportTablespace runs ALTER TABLE `table` IMPORT TABLESPACE
func ImportTablespace(conn model.Connection, dbName, tableName string) error {
	db, err := OpenDB(conn, dbName)
	if err != nil {
		return err
	}
	defer db.Close()

	query := fmt.Sprintf("SET FOREIGN_KEY_CHECKS = 0; ALTER TABLE `%s` IMPORT TABLESPACE;", EscapeIdentifier(tableName))
	_, err = db.Exec(query)
	return err
}
