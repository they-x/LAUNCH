package main

import (
	"fmt"
	"os"

	dmg "github.com/jetbrains/go-dmg-writer"
)

func main() {
	if len(os.Args) != 4 {
		fmt.Fprintln(os.Stderr, "Usage: packpanel-dmg SOURCE OUTPUT NAME")
		os.Exit(2)
	}
	image := &dmg.DMG{
		VolumeName:   os.Args[3],
		OwnerID:      dmg.OwnerIDUnset,
		GroupID:      dmg.OwnerIDUnset,
		PartitionMap: true,
	}
	if err := image.Create(os.Args[1], os.Args[2], dmg.ModeReadOnlyCompressed); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}
