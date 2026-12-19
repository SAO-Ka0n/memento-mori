"""Mac에서 실기기용 Haru.app과 그 안의 위젯이 같은 App Group으로 서명됐는지 읽는다."""
import argparse
from pathlib import Path
import plistlib
import subprocess


def latest_app():
    root = Path.home() / "Library/Developer/Xcode/DerivedData"
    apps = root.glob("*/Build/Products/*-iphoneos/Haru.app")
    return max(apps, key=lambda path: path.stat().st_mtime, default=None)


def read_target(bundle):
    with (bundle / "Info.plist").open("rb") as stream:
        info = plistlib.load(stream)
    if "iPhoneOS" not in info.get("CFBundleSupportedPlatforms", []):
        raise ValueError(f"{bundle.name} 실기기용 빌드를 선택하세요.")
    result = subprocess.run(
        ["/usr/bin/codesign", "--display", "--entitlements", "-", "--xml", str(bundle)],
        capture_output=True,
    )
    if result.returncode or not result.stdout:
        raise ValueError(f"{bundle.name} 서명 권한을 읽지 못했습니다. Xcode에서 iPhone을 선택해 다시 빌드하세요.")
    entitlements = plistlib.loads(result.stdout)
    groups = entitlements.get("com.apple.security.application-groups", [])
    if not isinstance(groups, list) or not all(isinstance(item, str) for item in groups):
        raise ValueError(f"{bundle.name}의 App Groups 서명 형식이 잘못되었습니다.")
    team = entitlements.get("com.apple.developer.team-identifier")
    print(f"{bundle.name}  App Groups = {', '.join(groups) or '없음'}")
    return info.get("HaruAppGroup"), groups, team


def check(app):
    targets = [read_target(app), read_target(app / "PlugIns/HaruWidgets.appex")]
    (first, _, team), (second, _, other_team) = targets
    if not team or team != other_team:
        raise ValueError("두 타깃의 서명 팀을 확인하세요.")
    if first != second:
        raise ValueError("두 타깃의 HaruAppGroup 설정이 다릅니다. xcodegen generate 후 다시 빌드하세요.")
    if first is None:
        # 이전 버전은 Info.plist 대신 Board.swift에 이 이름을 직접 적었다.
        first = "group.io.github.saoka0n.adaygiven"
        print("HaruAppGroup 설정이 없어 구버전 기본값으로 서명만 검사합니다. 새 버전이면 xcodegen generate 후 다시 빌드하세요.")
    if not all(first in groups for _, groups, _ in targets):
        raise ValueError(f"두 타깃 모두 Signing & Capabilities → App Groups에서 {first}을 선택하세요.")
    print(f"통과  같은 팀의 두 서명에 {first}이 있습니다. 위젯에 표시되는지는 기기에서 확인하세요.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("app", nargs="?", type=Path, help="Haru.app 경로. 생략하면 가장 최근 실기기 빌드")
    args = parser.parse_args()
    app = args.app or latest_app()
    if app is None:
        parser.exit(2, "실기기용 Haru.app을 찾지 못했습니다. Xcode 빌드 후 경로를 지정하세요.\n")
    print(f"대상  {app}")
    try:
        check(app)
    except (OSError, ValueError, plistlib.InvalidFileException) as error:
        parser.exit(1, f"확인 필요  {error}\n")
