# typed: false
# frozen_string_literal: true

class Callora < Formula
  desc "Multi-framework OpenAPI generator and Postman-clean API Studio"
  homepage "https://github.com/Tectriad/callora"
  version "1.0.8"
  license "MIT"

  head "https://github.com/Tectriad/callora.git", branch: "main"

  head do
    depends_on "go" => :build
  end

  on_macos do
    on_arm do
      url "https://github.com/Tectriad/callora/releases/download/v1.0.8/callora_v1.0.8_darwin_arm64.tar.gz"
      sha256 "bc447c82634b2d82a2afd8e98769a5637fb5405507f790f790ce39b54aa9d19c"
    end
    on_intel do
      url "https://github.com/Tectriad/callora/releases/download/v1.0.8/callora_v1.0.8_darwin_amd64.tar.gz"
      sha256 "8e9126396565ee2ce6f3aee6c99135e05ab4a65ed66dc9eb93e8b49ed1591b71"
    end
  end

  on_linux do
    on_arm do
      url "https://github.com/Tectriad/callora/releases/download/v1.0.8/callora_v1.0.8_linux_arm64.tar.gz"
      sha256 "2d97a16175c69edf5d5408650c9af05e919df1e5a6627f2ddbd2dae63a8e4b57"
    end
    on_intel do
      url "https://github.com/Tectriad/callora/releases/download/v1.0.8/callora_v1.0.8_linux_amd64.tar.gz"
      sha256 "1c26701167bf02bb2d6c0e3123085ced21a93b4fcb90885c7a88662d1f525f01"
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
