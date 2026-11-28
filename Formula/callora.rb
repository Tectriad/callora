# typed: false
# frozen_string_literal: true

class Callora < Formula
  desc "Multi-framework OpenAPI generator and Postman-clean API Studio"
  homepage "https://github.com/Tectriad/callora"
  version "1.0.6"
  license "MIT"

  head "https://github.com/Tectriad/callora.git", branch: "main"

  head do
    depends_on "go" => :build
  end

  on_macos do
    on_arm do
      url "https://github.com/Tectriad/callora/releases/download/v1.0.6/callora_v1.0.6_darwin_arm64.tar.gz"
      sha256 "REPLACE_ON_RELEASE_DARWIN_ARM64"
    end
    on_intel do
      url "https://github.com/Tectriad/callora/releases/download/v1.0.6/callora_v1.0.6_darwin_amd64.tar.gz"
      sha256 "REPLACE_ON_RELEASE_DARWIN_AMD64"
    end
  end

  on_linux do
    on_arm do
      url "https://github.com/Tectriad/callora/releases/download/v1.0.6/callora_v1.0.6_linux_arm64.tar.gz"
      sha256 "REPLACE_ON_RELEASE_LINUX_ARM64"
    end
    on_intel do
      url "https://github.com/Tectriad/callora/releases/download/v1.0.6/callora_v1.0.6_linux_amd64.tar.gz"
      sha256 "REPLACE_ON_RELEASE_LINUX_AMD64"
    end
  end

  def install
    if build.head?
      system "go", "build", *std_go_args(ldflags: "-s -w"), "./cmd/callora"
    else
      bin.install "callora"
    end
  end

  test do
    assert_match "Callora CLI", shell_output("#{bin}/callora version")
  end
end
