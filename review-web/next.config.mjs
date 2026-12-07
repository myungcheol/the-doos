export default {
  async redirects() {
    return [
      { source: '/', destination: '/review/001', permanent: false },
      { source: '/book', destination: '/book/cover/cover', permanent: false },
    ];
  },
};
