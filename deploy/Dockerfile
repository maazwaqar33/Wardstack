FROM scratch
COPY bin/ /usr/lib/wardstack/bin/
COPY web/ /usr/lib/wardstack/web/
COPY GO_NOTICES.txt /usr/lib/wardstack/
USER 65000:65000
ENTRYPOINT ["/usr/lib/wardstack/bin/agent"]
CMD ["-help"]
