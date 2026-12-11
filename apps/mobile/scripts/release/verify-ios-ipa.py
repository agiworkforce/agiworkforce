#!/usr/bin/env python3

import plistlib
import sys
import zipfile

# The app extensions apps/mobile/app.config.js adds, by bundle identifier suffix.
EXTENSIONS = {"share-extension": "share extension", "widgets": "widgets extension"}


def verify(ipa_path: str, expected_version: str, expected_bundle_id: str) -> None:
    with zipfile.ZipFile(ipa_path) as archive:
        app_plists = [
            name
            for name in archive.namelist()
            if name.startswith("Payload/")
            and name.count("/") == 2
            and name.endswith(".app/Info.plist")
        ]
        if len(app_plists) != 1:
            raise ValueError("IPA must contain exactly one Payload app Info.plist")

        app_path = app_plists[0]
        app = plistlib.loads(archive.read(app_path))
        if app.get("CFBundleIdentifier") != expected_bundle_id:
            raise ValueError("IPA bundle identifier does not match the release configuration")
        if app.get("CFBundleShortVersionString") != expected_version:
            raise ValueError("IPA app version does not match the release configuration")

        build_number = app.get("CFBundleVersion")
        if not isinstance(build_number, str) or not build_number:
            raise ValueError("IPA app build number is missing")

        extension_prefix = app_path.removesuffix("Info.plist") + "PlugIns/"
        extension_plists = [
            name
            for name in archive.namelist()
            if name.startswith(extension_prefix)
            and name.endswith(".appex/Info.plist")
            and name.count("/") == 4
        ]
        extensions = {}
        for name in extension_plists:
            extension = plistlib.loads(archive.read(name))
            extensions[extension.get("CFBundleIdentifier")] = extension
        expected_extensions = {
            f"{expected_bundle_id}.{suffix}": label for suffix, label in EXTENSIONS.items()
        }
        if set(extensions) != set(expected_extensions):
            raise ValueError(
                "IPA app extensions do not match the release configuration "
                f"(expected {', '.join(sorted(expected_extensions))})"
            )
        for extension_id, label in expected_extensions.items():
            extension = extensions[extension_id]
            if extension.get("CFBundleShortVersionString") != expected_version:
                raise ValueError(f"IPA {label} version does not match the app")
            if extension.get("CFBundleVersion") != build_number:
                raise ValueError(f"IPA {label} build number does not match the app")

    print(f"Verified iOS IPA: {expected_bundle_id} {expected_version} ({build_number})")


if __name__ == "__main__":
    if len(sys.argv) != 4:
        sys.exit("usage: verify-ios-ipa.py <ipa> <version> <bundle-id>")
    try:
        verify(*sys.argv[1:])
    except (OSError, ValueError, zipfile.BadZipFile, plistlib.InvalidFileException) as error:
        sys.exit(f"iOS IPA verification failed: {error}")
